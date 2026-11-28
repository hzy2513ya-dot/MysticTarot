import { randomBytes } from 'node:crypto';
import { config } from '../src/config.js';
import { Database } from '../src/db/database.js';
import { UsersRepository } from '../src/db/repositories/users.js';
import { hashPassword, validatePassword } from '../src/auth/passwords.js';

function argValue(name: string): string {
  const index = process.argv.indexOf(name);
  return index >= 0 ? (process.argv[index + 1] ?? '') : '';
}

function generatedPassword(): string {
  return `Mt-${randomBytes(12).toString('base64url')}`;
}

async function main(): Promise<void> {
  const email = (argValue('--email') || process.env.ADMIN_EMAIL || config.initialAdminEmail).trim().toLowerCase();
  let password = process.env.ADMIN_PASSWORD || argValue('--password');
  let generated = false;
  if (!email) throw new Error('缺少管理员邮箱：使用 --email 或 ADMIN_EMAIL');
  if (!password) {
    password = generatedPassword();
    generated = true;
  }
  const passwordError = validatePassword(password);
  if (passwordError) throw new Error(passwordError);

  const db = new Database(config.dbPath);
  try {
    const users = new UsersRepository(db);
    const hash = await hashPassword(password);
    const existing = users.findByEmail(email);
    let userId: string;
    let created = false;
    if (!existing) {
      const user = users.createRegistered(email, hash, 'Asia/Shanghai');
      users.setRole(user.id, 'admin');
      userId = user.id;
      created = true;
    } else if (existing.accountType === 'guest') {
      const upgraded = users.upgradeGuest(existing.id, email, hash);
      if (!upgraded) throw new Error('游客账号升级失败');
      users.setRole(upgraded.id, 'admin');
      userId = upgraded.id;
    } else {
      users.setPasswordHash(existing.id, hash);
      users.setRole(existing.id, 'admin');
      userId = existing.id;
    }
    console.log(
      JSON.stringify(
        {
          ok: true,
          userId,
          email,
          created,
          passwordGenerated: generated,
          ...(generated ? { password } : {}),
        },
        null,
        2,
      ),
    );
    if (generated) {
      console.error('请立即保存上面的初始密码；它只显示这一次。');
    }
  } finally {
    db.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

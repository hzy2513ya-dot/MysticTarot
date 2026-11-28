' Launch Mystic Tarot without a console window.
' Keep this file in the project root and create a shortcut to it inside
' shell:startup if you want the site to start when you sign in to Windows.
Option Explicit

Dim fso, shell, here, target
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

here = fso.GetParentFolderName(WScript.ScriptFullName)
target = fso.BuildPath(here, "start-server.cmd")

If Not fso.FileExists(target) Then
    MsgBox "start-server.cmd was not found next to this script:" & vbCrLf & here, vbExclamation, "Mystic Tarot"
    WScript.Quit 1
End If

shell.Run "cmd.exe /c """ & target & """", 0, False

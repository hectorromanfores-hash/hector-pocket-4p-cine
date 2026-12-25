Dim s, a, i
Set s = CreateObject("WScript.Shell")
s.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
a = ""
For i = 0 To WScript.Arguments.Count - 1
  a = a & " " & WScript.Arguments(i)
Next
s.Run """" & s.CurrentDirectory & "\node.exe"" ""panel.mjs""" & a, 0, False

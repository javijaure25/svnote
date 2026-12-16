// SVNote.exe: el único icono del USB. Lo compila «npm run empaquetar» con el csc.exe
// que ya trae Windows (.NET Framework 4), con el icono svnote.ico. Sin consola.
// Busca node\node.exe y app\iniciar.mjs junto a sí mismo: funciona con cualquier letra de disco.
// Si SVNote no arranca, enseña el mensaje de iniciar.mjs en una ventanita.
// Alternativa si un antivirus bloquea el .exe: app\SVNote.bat (hace lo mismo, con consola).
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("SVNote")]
[assembly: System.Reflection.AssemblyProduct("SVNote")]
[assembly: System.Reflection.AssemblyDescription("Abre SVNote (cuaderno de laboratorio)")]

static class Lanzador
{
    [STAThread]
    static int Main()
    {
        string carpeta = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(carpeta, @"node\node.exe");
        string iniciar = Path.Combine(carpeta, @"app\iniciar.mjs");
        if (!File.Exists(node) || !File.Exists(iniciar))
        {
            MessageBox.Show("No encuentro node\\node.exe o app\\iniciar.mjs junto a SVNote.exe.\n\n" +
                "SVNote.exe tiene que estar en la carpeta SVNote, al lado de app y node.",
                "SVNote", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
        var psi = new ProcessStartInfo(node, "\"" + iniciar + "\"");
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WorkingDirectory = carpeta;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        psi.StandardOutputEncoding = Encoding.UTF8;
        psi.StandardErrorEncoding = Encoding.UTF8;
        try
        {
            using (var p = Process.Start(psi))
            {
                var err = p.StandardError.ReadToEndAsync();
                string salida = p.StandardOutput.ReadToEnd();
                p.WaitForExit();
                if (p.ExitCode != 0)
                {
                    string texto = (err.Result.Trim().Length > 0 ? err.Result : salida).Trim();
                    MessageBox.Show(texto.Length > 0 ? texto : "SVNote no ha podido arrancar.",
                        "SVNote", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
                return p.ExitCode;
            }
        }
        catch (Exception e)
        {
            MessageBox.Show("SVNote no ha podido arrancar:\n\n" + e.Message, "SVNote",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}

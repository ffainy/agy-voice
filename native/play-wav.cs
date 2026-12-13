using System;
using System.IO;
using System.Media;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        if (args == null || args.Length == 0 || string.IsNullOrWhiteSpace(args[0]))
        {
            return 2;
        }

        string path = args[0];
        if (!File.Exists(path))
        {
            return 2;
        }

        try
        {
            using (var player = new SoundPlayer(path))
            {
                player.Load();
                player.PlaySync();
            }
            return 0;
        }
        catch
        {
            return 1;
        }
    }
}

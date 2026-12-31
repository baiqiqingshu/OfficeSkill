using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.VisualBasic;

public static class WincRename
{
    const string Title = "Winc 便携版改名";
    const int Version = 16, ResourceId = 1;
    delegate bool LanguageCallback(IntPtr module, IntPtr type, IntPtr id, ushort language, IntPtr param);

    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr LoadLibraryEx(string path, IntPtr file, int flags);
    [DllImport("kernel32")]
    static extern bool FreeLibrary(IntPtr module);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool EnumResourceLanguages(IntPtr module, int type, int id, LanguageCallback callback, IntPtr param);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr FindResourceEx(IntPtr module, int type, int id, ushort language);
    [DllImport("kernel32", SetLastError = true)]
    static extern int SizeofResource(IntPtr module, IntPtr resource);
    [DllImport("kernel32", SetLastError = true)]
    static extern IntPtr LoadResource(IntPtr module, IntPtr resource);
    [DllImport("kernel32", SetLastError = true)]
    static extern IntPtr LockResource(IntPtr resource);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr BeginUpdateResource(string path, bool deleteExisting);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool UpdateResource(IntPtr update, int type, int id, ushort language, byte[] bytes, int size);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool EndUpdateResource(IntPtr update, bool discard);

    static IntPtr Check(IntPtr handle)
    {
        if (handle == IntPtr.Zero) throw new Win32Exception();
        return handle;
    }

    static byte[] ReadVersion(string path, out ushort language)
    {
        // LOAD_LIBRARY_AS_DATAFILE: never execute the selected program.
        IntPtr module = Check(LoadLibraryEx(path, IntPtr.Zero, 2));
        try
        {
            ushort lang = 0;
            int count = 0;
            LanguageCallback collect = (m, t, i, l, p) => { lang = l; count++; return true; };
            if (!EnumResourceLanguages(module, Version, ResourceId, collect, IntPtr.Zero))
                throw new Win32Exception();
            if (count != 1) throw new InvalidDataException("仅支持单语言版本资源。");
            language = lang;
            IntPtr info = Check(FindResourceEx(module, Version, ResourceId, lang));
            byte[] bytes = new byte[SizeofResource(module, info)];
            Marshal.Copy(Check(LockResource(Check(LoadResource(module, info)))), bytes, 0, bytes.Length);
            return bytes;
        }
        finally { FreeLibrary(module); }
    }

    static int Align(int n) { return (n + 3) & ~3; }

    // VERSIONINFO blocks are DWORD-aligned. Text lengths count UTF-16 units,
    // binary lengths count bytes, and each parent includes its children's padding.
    static int Rewrite(byte[] data, int start, int limit, BinaryWriter output, string name, int depth)
    {
        if (depth > 3 || start + 8 > limit) throw new InvalidDataException();
        int end = start + BitConverter.ToUInt16(data, start);
        int units = BitConverter.ToUInt16(data, start + 2);
        ushort type = BitConverter.ToUInt16(data, start + 4);
        if (end > limit || type > 1) throw new InvalidDataException();
        int pos = start + 6;
        while (pos + 2 <= end && BitConverter.ToUInt16(data, pos) != 0) pos += 2;
        if (pos + 2 > end) throw new InvalidDataException();
        string key = Encoding.Unicode.GetString(data, start + 6, pos - start - 6);
        int value = Align(pos + 2);
        int size = units * (type == 1 ? 2 : 1);
        if (value + size > end) throw new InvalidDataException();
        string replacement = null;
        if (depth == 3 && type == 1)
        {
            switch (key)
            {
                case "FileDescription":
                case "ProductName":
                case "InternalName": replacement = name; break;
                case "OriginalFilename": replacement = name + ".exe"; break;
            }
        }
        Stream stream = output.BaseStream;
        long block = stream.Position;
        output.Write((ushort)0);
        output.Write((ushort)(replacement == null ? units : replacement.Length + 1));
        output.Write(type);
        output.Write(data, start + 6, value - start - 6);
        if (replacement == null) output.Write(data, value, size);
        else output.Write(Encoding.Unicode.GetBytes(replacement + "\0"));
        int child = Align(value + size);
        while (child < end)
        {
            while (stream.Position % 4 != 0) output.Write((byte)0);
            child = Align(Rewrite(data, child, end, output, name, depth + 1));
        }
        long next = stream.Position;
        stream.Position = block;
        output.Write(checked((ushort)(next - block)));
        stream.Position = next;
        return end;
    }

    static void Patch(string path, string name)
    {
        var original = FileVersionInfo.GetVersionInfo(path);
        if (original.ProductName != "Winc" || original.CompanyName != "DEEIX" ||
            !String.Equals(original.OriginalFilename, "winc.exe", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("请选择解压后的 Winc 主程序 winc.exe，不是安装包。");
        ushort language;
        byte[] data = ReadVersion(path, out language);
        using (var buffer = new MemoryStream())
        using (var writer = new BinaryWriter(buffer))
        {
            Rewrite(data, 0, data.Length, writer, name, 0);
            data = buffer.ToArray();
        }
        IntPtr update = Check(BeginUpdateResource(path, false));
        if (!UpdateResource(update, Version, ResourceId, language, data, data.Length))
        {
            var error = new Win32Exception();
            EndUpdateResource(update, true);
            throw error;
        }
        if (!EndUpdateResource(update, false)) throw new Win32Exception();
        var result = FileVersionInfo.GetVersionInfo(path);
        if (result.FileDescription != name || result.ProductName != name ||
            result.InternalName != name || result.OriginalFilename != name + ".exe" ||
            result.FileVersion != original.FileVersion || result.CompanyName != original.CompanyName)
            throw new InvalidDataException("版本信息校验失败，未生成副本。");
    }

    public static string CreateCopy(string source, string name)
    {
        name = Regex.Replace(name.Trim(), @"(?i)\.exe$", "");
        if (name.Length == 0 || name.Length > 100 || name.EndsWith(".") || name.EndsWith(" ") ||
            name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            Regex.IsMatch(name, @"(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9]) *(\.|$)"))
            throw new ArgumentException("请输入有效的 Windows 文件名，最多 100 个字符。");
        string folder = Path.GetDirectoryName(Path.GetFullPath(source));
        string target = Path.Combine(folder, name + ".exe");
        if (File.Exists(target) || Directory.Exists(target))
            throw new IOException("同名文件或目录已存在，请换一个名称。");
        string temp = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".tmp");
        File.Copy(source, temp, false);
        try
        {
            File.SetAttributes(temp, FileAttributes.Normal);
            Patch(temp, name);
            File.Move(temp, target);
            return target;
        }
        catch { File.Delete(temp); throw; }
    }

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        using (var picker = new OpenFileDialog { Title = "选择便携版目录中的 winc.exe", Filter = "Winc 主程序|winc.exe|应用程序|*.exe" })
        {
            if (picker.ShowDialog() != DialogResult.OK) return;
            string name = "MyEditor";
            while (true)
            {
                name = Interaction.InputBox("输入新名称（无需 .exe），在原目录生成副本。\r\n原文件保持不变。副本不保留有效的原厂签名。", Title, name);
                if (name.Length == 0) return;
                try
                {
                    string path = CreateCopy(picker.FileName, name);
                    MessageBox.Show("已生成并核对版本信息：\r\n" + path + "\r\n\r\n请先完全退出 Winc，再启动副本。", Title);
                    return;
                }
                catch (Exception e)
                {
                    MessageBox.Show(e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    if (!(e is IOException || e is ArgumentException)) return;
                }
            }
        }
    }
}

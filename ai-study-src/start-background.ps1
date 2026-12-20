$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
try {
    $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{
        ShowWindow = [uint16]0
    }
    $result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $env:AI_STUDY_BACKGROUND_COMMAND
        ProcessStartupInformation = $startup
    }
    if ($null -eq $result.ReturnValue) {
        throw 'Win32_Process.Create 未返回状态码'
    }
    if ($result.ReturnValue -ne 0) {
        throw ('Win32_Process.Create 返回错误码 {0}' -f $result.ReturnValue)
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}

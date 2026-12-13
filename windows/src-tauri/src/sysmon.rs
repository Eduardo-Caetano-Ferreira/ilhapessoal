// "Meu PC": the Painel pill's processor load, memory load and the programs
// that weigh the most right now. Read-only, nothing leaves this computer.
//
// The processor load is the share of non-idle time since the previous call, so
// the first answer after launch is 0 and the card asks again every few seconds.

use serde::Serialize;

#[derive(Serialize, Default, Clone)]
pub struct HeavyProcess {
    pub name: String,
    /// Working set, megabytes, all the program's processes added up.
    pub mem_mb: u32,
}

#[derive(Serialize, Default, Clone)]
pub struct SysStats {
    /// 0-100.
    pub cpu: u32,
    /// 0-100.
    pub ram: u32,
    pub top: Vec<HeavyProcess>,
}

#[tauri::command]
pub async fn sysmon_stats() -> SysStats {
    // The process walk takes a few milliseconds: off the async runtime's threads.
    tokio::task::spawn_blocking(read).await.unwrap_or_default()
}

#[cfg(windows)]
fn read() -> SysStats {
    use std::collections::HashMap;
    use std::sync::Mutex;
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    use windows::Win32::System::Threading::{GetSystemTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};

    static LAST: Mutex<Option<(u64, u64, u64)>> = Mutex::new(None);
    let ft = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;

    let mut out = SysStats::default();
    unsafe {
        // CPU: kernel time includes idle time.
        let (mut idle, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
        if GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).is_ok() {
            let now = (ft(idle), ft(kernel), ft(user));
            if let Ok(mut last) = LAST.lock() {
                if let Some(prev) = *last {
                    let busy_and_idle = (now.1 - prev.1) + (now.2 - prev.2);
                    let idle_d = now.0 - prev.0;
                    if busy_and_idle > 0 {
                        out.cpu = (((busy_and_idle - idle_d.min(busy_and_idle)) * 100) / busy_and_idle) as u32;
                    }
                }
                *last = Some(now);
            }
        }

        let mut mem = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
        if GlobalMemoryStatusEx(&mut mem).is_ok() {
            out.ram = mem.dwMemoryLoad.min(100);
        }

        // The heaviest programs: processes of one program (a browser has dozens) are added up.
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut by_name: HashMap<String, u64> = HashMap::new();
        let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
        while more {
            let pid = entry.th32ProcessID;
            if pid > 4 {
                if let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                    let mut counters = PROCESS_MEMORY_COUNTERS::default();
                    let cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
                    if K32GetProcessMemoryInfo(process, &mut counters, cb).as_bool() {
                        let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                        let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
                        *by_name.entry(name).or_default() += counters.WorkingSetSize as u64;
                    }
                    let _ = CloseHandle(process);
                }
            }
            more = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);

        let mut list: Vec<(String, u64)> = by_name.into_iter().collect();
        list.sort_by(|a, b| b.1.cmp(&a.1));
        out.top = list
            .into_iter()
            .take(4)
            .map(|(name, bytes)| HeavyProcess {
                name: name.strip_suffix(".exe").map(str::to_string).unwrap_or(name),
                mem_mb: (bytes / 1_048_576) as u32,
            })
            .collect();
    }
    out
}

#[cfg(not(windows))]
fn read() -> SysStats {
    // Linux: the load from /proc; no per-program list.
    use std::sync::Mutex;
    static LAST: Mutex<Option<(u64, u64)>> = Mutex::new(None);
    let mut out = SysStats::default();
    if let Ok(stat) = std::fs::read_to_string("/proc/stat") {
        if let Some(line) = stat.lines().next() {
            let n: Vec<u64> = line.split_whitespace().skip(1).filter_map(|v| v.parse().ok()).collect();
            if n.len() >= 5 {
                let total: u64 = n.iter().sum();
                let idle = n[3] + n[4];
                if let Ok(mut last) = LAST.lock() {
                    if let Some((pt, pi)) = *last {
                        let dt = total.saturating_sub(pt);
                        if dt > 0 {
                            out.cpu = ((dt - idle.saturating_sub(pi).min(dt)) * 100 / dt) as u32;
                        }
                    }
                    *last = Some((total, idle));
                }
            }
        }
    }
    if let Ok(info) = std::fs::read_to_string("/proc/meminfo") {
        let get = |key: &str| {
            info.lines()
                .find(|l| l.starts_with(key))
                .and_then(|l| l.split_whitespace().nth(1))
                .and_then(|v| v.parse::<u64>().ok())
        };
        if let (Some(total), Some(avail)) = (get("MemTotal:"), get("MemAvailable:")) {
            if total > 0 {
                out.ram = ((total - avail.min(total)) * 100 / total) as u32;
            }
        }
    }
    out
}

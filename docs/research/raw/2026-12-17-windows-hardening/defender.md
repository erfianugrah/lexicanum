# Defender hardening research (lexicanum#178), audit of the Windows Club article

Researched 2026-12-17/18 UTC. Defensive only. All Learn pages below were opened this session.
Nothing was run on a live machine, so every row is "documentation", not "observed".

Base URL for Learn: https://learn.microsoft.com/en-us/defender-endpoint/

## 1. The article under audit

https://www.thewindowsclub.com/harden-windows-defender-highest-levels-windows-10 (fetch tool shows 2023-06-09).

| Article claim | Learn says | Verdict |
| --- | --- | --- |
| "By default, Windows Defender is set in a low protection mode" | Cloud protection "is enabled by default" (specify-cloud-protection-level-microsoft-defender-antivirus) | Unsupported |
| gpedit.msc > Windows Defender Antivirus > MAPS: Join MAPS, Block at First Sight, local override, send samples | Same path, now "Microsoft Defender Antivirus > MAPS"; settings "Join Microsoft MAPS", "Send file samples when further analysis is required" (cloud-protection-configure); BAFS page adds "Configure the 'Block at First Sight' feature" | Correct (name updated) |
| Join MAPS: Disabled / Basic / Advanced as a hardening choice | "In Windows 10 and Windows 11, there is no difference between the Basic and Advanced reporting options ... choosing either setting results in the same level of cloud protection" | Basic vs Advanced is not a lever |
| Enable "Configure local setting override for reporting to Microsoft MAPS" | The article's own text says it lets the local preference take priority over Group Policy; not in Learn's cloud protection setting list | Loosens central control; not a hardening change |
| BAFS needs MAPS, sample submission Safe/All, scan downloads, real-time protection on | Learn: sample options "Send safe samples (0x1)", "Send all samples (0x3)"; "Always prompt (0x0) lowers the protection state"; "Never send (0x2) prevents block at first sight from functioning" | Consistent |
| Cloud protection level "Default / High" | GP: Default, Moderate, High, High+, Zero tolerance. PowerShell: Default, High, HighPlus, ZeroTolerance. Intune: Not configured, High, High plus, Zero tolerance | Incomplete |
| Extended cloud check, 10 s default, up to 60 s | Learn page for it returned 404 when I tried | Unverified |
| Home registry: Spynet\SpynetReporting=2, MpEngine\MpCloudBlockLevel=2 (High) | Learn names the key path `HKLM\SOFTWARE\Policies\Microsoft\Windows Defender\MpEngine` and `Set-MpPreference -CloudBlockLevel High`; numeric value 2 = High is in no page read. Tamper protection: "Attempts to modify Microsoft Defender Antivirus settings through the registry are blocked" | Values unverified; registry route can silently not apply when tamper protection is on. Prefer the cmdlet |
| Omissions | No tamper protection, PUA, network protection, CFA, ASR, exclusions, third-party AV | Major gaps |

Recalled, not read this session: gpedit.msc is absent on Home editions.

## 2. Cloud protection and block at first sight

Pages: specify-cloud-protection-level-microsoft-defender-antivirus, cloud-protection-configure, configure-block-at-first-sight-microsoft-defender-antivirus.
- "Cloud protection is enabled by default, and we recommend keeping it turned on."
- Levels: High "Aggressively blocks unknown files while optimizing client performance. This option increases the chance of false positives."; High plus "might affect client performance"; Zero tolerance "Blocks all unknown executable files."
- Set (elevated PowerShell): `Set-MpPreference -MAPSReporting Advanced`; `Set-MpPreference -SubmitSamplesConsent SendSafeSamples` (or `SendAllSamples`); `Set-MpPreference -CloudBlockLevel High`.
- Verify: `Get-MpPreference | Select-Object MAPSReporting, SubmitSamplesConsent, CloudBlockLevel` (MAPSReporting 2 = Advanced; consent 1 or 3).
- BAFS enable: `Set-MpPreference -MAPSReporting Advanced -SubmitSamplesConsent SendSafeSamples -DisableBlockAtFirstSeen $false`. Verify `Get-MpPreference | Select-Object MAPSReporting, SubmitSamplesConsent, DisableBlockAtFirstSeen` expecting 2, 1 or 3, False.
- BAFS scope: "executable files and nonportable executable files (such as JS, VBS, or macros)" downloaded from or originating in the Internet zone.
- Unmanaged UI: Windows Security > Virus & threat protection > Manage settings > "Cloud-delivered protection" and "Automatic sample submission". "The Windows Security app doesn't provide a setting to configure the cloud protection level." Policy-managed settings appear dimmed.
- The cloud protection page's feature table carries Defender for Endpoint Plan 1/2 subscription tags for BAFS, tamper protection, etc. Unresolved: how that squares with these being Windows Security toggles on unmanaged devices. Treat the tags as enterprise management scope until tested on a Home machine.
- ASR interaction: three rules (Adobe Reader child processes, executable content from email, JS/VBS launching downloaded executables) give EDR alerts only at High plus or Zero tolerance, and pop-ups only at High, High plus, Zero tolerance (attack-surface-reduction-rules-reference). A reason to choose High.

## 3. Tamper protection

Page: prevent-changes-to-security-settings-with-tamper-protection (canonical tamper-protection-overview).
- When enabled these cannot be changed: real-time protection, behavior monitoring, cloud protection, IOAV, security intelligence updates, notifications, archive scanning; "Exclusions can't be modified or added" (linked page tamper-protection-antivirus-exclusions says protection of exclusions applies "under certain conditions"; not opened); "Attempts to modify Microsoft Defender Antivirus settings through the registry are blocked."
- "changes made through a management tool, including Group Policy, might appear to succeed, but tamper protection blocks the changes."
- Requirements: Windows 10 or later. Windows Security app route: "The Windows device isn't managed by a security team."
- It "continues to protect the Microsoft Defender Antivirus service ... when Defender Antivirus runs in passive mode" and does not affect non-Microsoft AV registration.
- Unverified (configure page 404): Windows Security click path, Home default state, `Get-MpComputerStatus` tamper field (recalled name IsTamperProtected).

## 4. PUA protection

Page: detect-block-potentially-unwanted-apps-microsoft-defender-antivirus.
- Defaults, device not onboarded to Defender for Endpoint: security intelligence >= 1.329.495.0 -> Audit (2); older -> Disabled (0). Onboarded: Block (1) on Windows 10 2004+ and servers; Audit on Windows 11 22H2+ where Smart App Control exists.
- Enforce via Security Settings Management, Intune, Configuration Manager, Group Policy or PowerShell cmdlets. Detections: "PUA:" prefix, Event Viewer.
- Edge: Settings > Privacy, search, and services > Security > "Block potentially unwanted apps"; "turned off by default", backed by SmartScreen.
- Recalled, not read: `Set-MpPreference -PUAProtection Enabled` / `Get-MpPreference | Select PUAProtection`. Verify on the cmdlet reference.

## 5. Network protection

Page: enable-network-protection.
- OS wording: "Windows 10, version 1709 or later, or Windows 11 (Pro or Enterprise)". Home not named. Hypothesis "not supported on Home", untested.
- Requires Defender AV in active mode, real-time protection, behavior monitoring and cloud-delivered protection on.
- `Set-MpPreference -EnableNetworkProtection Enabled | AuditMode | Disabled`; default Disabled. Verify `Get-MpPreference | Select-Object EnableNetworkProtection` (0 off, 1 block, 2 audit).
- Events: 1125 audit, 1126 block, 5007 settings changed.
- Learn advises audit mode in a test environment first.

## 6. Controlled folder access

Page: controlled-folder-access-configure.
- OS list: Windows 10 or later, Server 2019+; no edition limit stated. Default Disabled.
- `Set-MpPreference -EnableControlledFolderAccess Enabled | AuditMode | Disabled | BlockDiskModificationOnly | AuditDiskModificationOnly`. Verify `Get-MpPreference | Format-Table EnableControlledFolderAccess`.
- GUI: Windows Security > Virus & threat protection > Manage settings > Manage controlled folder access; GUI offers On/Off only.
- Protected folders: "an unmodifiable list of common folders" plus `Add-MpPreference -ControlledFolderAccessProtectedFolders`; allowed apps `-ControlledFolderAccessAllowedApplications`.
- Events: 1123 blocked, 1124 audited, 1127 sector-write block, 1128 sector-write audit, 5007.
- Not read: CFA overview (default folder list).

## 7. ASR rules

### 7.1 Edition and requirements
- Overview (attack-surface-reduction): "ASR rules are a Microsoft Defender Antivirus feature available on any edition of Windows that includes Microsoft Defender Antivirus (for example, Windows 11 Home). You can configure ASR rules locally on individual devices by using PowerShell. On Pro and Enterprise editions, you can also use Group Policy." Central management and reporting: Pro/Enterprise with Defender for Endpoint, Intune or Configuration Manager.
- Reference page says "configure ASR rules locally using PowerShell or Group Policy" for Home without the Pro qualifier: use the overview wording.
- Requirements: Defender AV Active mode (not Passive, not EDR block mode passive, not limited periodic scanning, not Off); real-time protection on; cloud-delivered protection "critical"; platform, engine and intelligence within two versions of current. Not available on Linux or macOS.
- Reporting: ASR report and device timeline need Defender for Endpoint Plan 2 or Defender for Business; advanced hunting needs Plan 2; Event Viewer works on any plan (attack-surface-reduction-rules-deployment-test).

### 7.2 The three standard protection rules (reference page)
| Rule (Intune name) | GUID | Hunting action types | Notes |
| --- | --- | --- | --- |
| Block abuse of exploited vulnerable signed drivers (Device) | 56a863a9-875e-4185-98a7-b882c64b5ce5 | AsrVulnerableSignedDriverAudited / Blocked | "prevents apps from saving vulnerable signed drivers ... It doesn't prevent loading existing drivers already on the computer." Dependencies none. Windows 10 1709+ |
| Block credential stealing from the Windows local security authority subsystem | 9e6c4e1f-7d60-472f-ba1a-a39ef669e4b2 | AsrLsassCredentialTheftAudited / Blocked | No Warn mode. Not required if LSA protection is on. Blocks access to LSASS memory, not execution. Noisy; Learn says audit may be skipped. Windows 10 1803+ |
| Block persistence through WMI event subscription | e6db77e5-3df2-4cf1-b95a-636979351e5b | AsrPersistenceThroughWmiAudited / Blocked | Windows 10 1903+. Configuration Manager clients rely on WMI, so audit first there |

- Learn: standard protection rules may be enabled in Block mode "without the need for extensive testing".
- Counter-evidence: the PowerShell example in attack-surface-reduction-rules-configure writes the WMI GUID as `e6db77e5-3df2-4cf1-b95a-636979351e5` (last group one character short of the reference page's `...351e5b`). Use the reference GUID.

### 7.3 Modes (overview)
0 Off; 1 Block; 2 Audit; 5 Not configured; 6 Warn (user Unblock for 24 h; admin approval needed from platform 4.18.26060). No Warn: LSASS rule, Office code injection. PowerShell also accepts Disabled, Enabled, AuditMode/Audit, NotConfigured, Warn.

### 7.4 Configure and verify
```
Set-MpPreference -AttackSurfaceReductionRules_Ids <guid>,<guid> -AttackSurfaceReductionRules_Actions Enabled,Enabled
```
`Set-` overwrites existing rules; `Add-MpPreference` adds. Verify with the Learn one-liner: `$p = Get-MpPreference;0..([math]::Min($p.AttackSurfaceReductionRules_Ids.Count,$p.AttackSurfaceReductionRules_Actions.Count)-1) | % {[pscustomobject]@{Id=$p.AttackSurfaceReductionRules_Ids[$_];Action=$p.AttackSurfaceReductionRules_Actions[$_]}} | Format-Table -AutoSize`.
Precedence: local Set-MpPreference lowest; Group Policy overwrites it at startup; MDM overwrites local and beats GP only with MDMWinsOverGP = 1; controlled configuration ignores GP, ConfigMgr and local settings.
GP path: Computer configuration > Administrative templates > Windows components > Microsoft Defender Antivirus > Microsoft Defender Exploit Guard > Attack Surface Reduction > "Configure Attack Surface Reduction rules" (value name = GUID, value 0/1/2/5/6; no quotes or spaces).

### 7.5 Audit, block and log IDs (attack-surface-reduction-windows-events)
Log: Applications and Services Logs > Microsoft > Windows > Windows Defender > Operational.
- 1121 rule fires in block mode
- 1122 rule fires in audit mode
- 1129 user overrides block in warn mode
- 5007 settings changed
Hunting action types (Plan 2) carry Audited/Blocked suffixes (7.2).

### 7.6 Exclusions for ASR
- Global: `-AttackSurfaceReductionOnlyExclusions`; list with `(Get-MpPreference).AttackSurfaceReductionOnlyExclusions`. Per-rule GP setting needs 24H2+ ADMX.
- "Excluding files or folders can severely reduce ASR rule protection. Excluded files are allowed to run, and no reports or events about the file are recorded."
- LSASS and WMI standard rules have "limited exclusion support".
- "Rule exclusions are better than turning off rules or switching them back to Audit mode."

### 7.7 Other rules
Sixteen more rules (reference page) need Audit first. Examples: Office child process d4f940ab-401b-4efc-aadc-ad5f3c50688a; email executable content be9ba2d9-53ea-4cdc-84e5-9b1eeee46550; obfuscated scripts 5beb7efe-fd9a-4556-801d-275e5ffc04cc; ransomware c1db55ab-c21a-4637-bb3f-a12568109d35. Cloud-dependent: prevalence/age, obfuscated scripts, ransomware.

## 8. Defender AV exclusions
Page: microsoft-defender-antivirus-exclusions-configure.
- "You usually don't need to define exclusions for Microsoft Defender Antivirus."
- Types: file/folder, extension, process (real-time only, not scheduled or on-demand scans), contextual.
- `Add-MpPreference -ExclusionPath | -ExclusionExtension | -ExclusionProcess`; list via `Get-MpPreference` properties of those names.
- `MpCmdRun.exe -CheckExclusion -Path <path>` (platform 4.18.2111-5.0+) reports excluded or not, not which entry.
- HideExclusionsFromLocalAdmins hides entries from Get-MpPreference, so an empty list on a managed device is not proof of none.
- The EICAR test file validates exclusions (documented method).

## 9. Third-party AV and passive mode
Page: microsoft-defender-antivirus-compatibility.
- Windows 10/11 not onboarded: Defender Active when primary; with a non-Microsoft AV it goes Disabled automatically (Smart App Control may force Passive/Hybrid).
- "In general, Microsoft Defender Antivirus can be set to passive mode only on endpoints that are onboarded to Defender for Endpoint."
- Check: `Get-MpComputerStatus`, field `AMRunningMode` (Normal, Passive, EDR Block Mode).
- Consequence: ASR, network protection, CFA and PUA depend on Defender AV being Active; a third-party primary AV on a non-onboarded client leaves them unenforced (ASR and network protection state this explicitly; CFA and PUA inferred).

## 10. Home vs managed summary (documentation only)
| Feature | Home | Pro/Enterprise unmanaged | Managed |
| --- | --- | --- | --- |
| Cloud protection, samples | Windows Security toggles, PowerShell | + GP | Intune/portal |
| Cloud block level | PowerShell only | + GP | Intune "Cloud block level" |
| ASR rules | any edition incl. Home, PowerShell | + GP | + Intune, reports (Plan 2/Business) |
| Network protection | not named as supported | supported | supported + report |
| CFA | no edition limit stated | + GP | + Intune |
| PUA | defaults in section 4 | + GP | + Intune |
| Tamper protection | Windows Security route listed for unmanaged; path unverified | same | Intune/portal, onboarding |
| ASR report/timeline/hunting | none (Event Viewer) | none | Plan 2 / Defender for Business |

## 11. Coverage ledger
Opened: Windows Club article; ASR overview, reference, configure, deploy-test, deploy-implement, monitor, events page; cloud protection (2 pages), BAFS, tamper overview, network protection, CFA configure, PUA, AV exclusions, AV compatibility.
Not opened or 404: extended cloud check (404), tamper configure (404), tamper exclusions page, exclusions overview, CFA overview, Get/Set-MpPreference cmdlet references, Windows Security support pages, Home gpedit absence, MpCloudBlockLevel numeric mapping, `-PUAProtection`, IsTamperProtected.
Observed on a live machine: nothing.

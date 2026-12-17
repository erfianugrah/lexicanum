# Windows 11 hardening baselines and third-party tools: source audit (lexicanum#178)

Research as of 2026-12-17 UTC. Public sources only. Paraphrase and short facts; no page dumps. "Read" = I fetched the page text this session. "Excerpt" = I saw only a search-result excerpt. Anything marked UNVERIFIED was not confirmed against a primary page.

## 1. Third-party tools and guides

### 1.1 HotCakeX Harden System Security (HSS) and AppControl Manager
- Sources (read): https://github.com/HotCakeX/Harden-Windows-Security (README), https://github.com/HotCakeX/Harden-Windows-Security/wiki/Introduction (App Control concepts). Excerpt: https://github.com/HotCakeX/Harden-Windows-Security/wiki/Harden-System-Security (page dated 2026-11-12).
- What it is: two Microsoft Store apps. HSS applies categories: Microsoft security baselines (+ overrides, M365 Apps baseline), ASR, BitLocker, Device Guard, TLS, lock screen, UAC, firewall, optional features, networking, Windows Update, Edge, certificate checking, country IP blocking, non-admin measures. Has a small SYSTEM service for verification of Intune-applied state. Levels Basic / Recommended / Complete (per Dormann). AppControl Manager authors App Control (WDAC) policies.
- Reader use: one tool that bundles the Microsoft baseline (via LGPO) with extra categories, a System State Backup/Restore, and a compliance check (`Confirm-SystemCompliance` in the PowerShell module; "Confirm & Verify" in the GUI, per 4sysops).
- Limits and contraindications:
  - Marketing claims in the README ("~98%", "99% protection", "nation state threats") are unmeasured assertions. Do not repeat them.
  - 4sysops review (https://4sysops.com/archives/assign-recommended-windows-security-settings-with-the-free-harden-windows-security-app/, 2025-06-11, excerpt): category is all-or-nothing, no per-setting selection; the baseline can break old or specialised software; rollback is per-component only for firewall rules, WDAC policies and process mitigations, otherwise "Unprotect" reverts everything it applied. So rollback is not a per-setting undo.
  - Dormann (below) lists concrete breakage after the Recommended level.
  - The repo and wiki advise against mixing third-party security products with the app's Defender features (wiki excerpt). Author opinion; not tested.
  - Delivery: the app is a Store app; the older module and one-line `irm | iex` script paths (kalilinuxtutorials mirror, 2024, excerpt) pipe a remote script into the shell. The guide should point at the Store app or a reviewed download, not the pipe-to-iex form.
  - 24H2 PR notes (https://github.com/HotCakeX/Harden-Windows-Security/pull/347, 2024, excerpt): two Defender GPO settings did not take effect on builds 26100.1742/1882, so the tool applies them through CIM. Shows policy-vs-actual state can differ; check with `Get-MpPreference`.
- Candidate disposition: INCLUDE as an optional path, Recommended level only, after backup/VM test; state all-or-nothing and rollback limits; no efficacy percentages.

### 1.2 Will Dormann (Tharros) two-part series
- Part 1 https://tharros.com/locking-down-windows-part-1-harden-system-security/ (2026-08-10). Read, first ~14k characters; the tail (from the VMware item onward) is unread.
- Part 2 https://tharros.com/locking-down-windows-part-2-appcontrol-manager/ (2026-08-31). Read, first ~16k characters; the supplemental-policy tail and any signing/removal section are unread.
- Part 1 facts: order is backup or VM clone, then HSS Recommended, then App Control. Recorded breakage after Recommended: RDP blocked (`SeDenyNetworkLogonRight` for the Local account group, plus "Deny log on through Remote Desktop Services"); SMB3-only breaks an old NAS; 42-day password expiry from the Microsoft baseline; mandatory ASLR breaks some UPX-packed installers and Cygwin fork (per-exe `Set-ProcessMitigation -Disable ForceRelocateImages`); ASR blocks Cygwin `find.exe` (per-file `Add-MpPreference -AttackSurfaceReductionOnlyExclusions`); machine inactivity lock crashed a 3D-enabled VMware guest on buggy Intel drivers; controlled folder access blocked `mkdir` from a shell; firewall SMB-In rule disabled. Supported OS list: Windows 11 22H2 to 25H2, Server 2025.
- Part 2 facts: Windows 11 Home cannot manage WDAC policy, so AppControl Manager does not apply. "Signed and Reputable" template with Audit on first. Deploying a WDAC policy, even in audit, activated a previously dormant AppLocker deny policy (Store blocked; evidence in the AppLocker log, not the CodeIntegrity log). PowerShell enters Constrained Language Mode with WDAC active even in audit; option "Disabled:Script Enforcement" reverts that and he calls it a hole. Event 3076 = would-have-blocked in audit. Merge audit findings into the one policy via "Create policy from Event Logs". A directory added in a supplemental policy allow-lists the files present at that time, not the directory.
- Limits: one practitioner's machines (a security researcher with VMs, NAS, Cygwin); "more secure than best AV/EDR" is his opinion; Part 2 as read does not walk signed-policy removal (the Microsoft procedure in section 3 does).
- Disposition: INCLUDE as the primary independent field-test evidence for breakage and ordering; cite the AppLocker and Constrained Language Mode surprises.

### 1.3 ConfigureDefender (Andy Ful)
- Sources (excerpt only): https://github.com/AndyFul/ConfigureDefender, https://www.ghacks.net/2018/10/29/configuredefender-windows-defender-configuration-tool/ (2018), https://malwaretips.com/threads/configuredefender-utility-for-windows-10-11.79039/ (forum post updated Dec 2025).
- What: portable GUI, mostly PowerShell cmdlets; presets DEFAULT / HIGH / INTERACTIVE / MAX (README). The 2018 gHacks list (Child Protection, Default, High) is outdated. Needs Windows 1809 or later.
- README: MAX "can produce many false positives even in the home environment". README also says it removes values under `HKLM\SOFTWARE\Policies\Microsoft\Windows Defender` because policy values override the tool, and that GPO refresh overrides its settings if the Defender policies are not "Not configured". gHacks says the same.
- Version: forum says 4.1.0.0 (Feb 2025), WinGet 4.0.1.1. Not checked against the release page: UNVERIFIED.
- Disposition: INCLUDE only as a "Defender settings front end" in a stacking warning; do not combine with HSS or any GPO/Intune that sets the same Defender values; do not recommend MAX.

### 1.4 DefenderUI (VoodooSoft)
- Sources (excerpt only): https://www.ghacks.net/2021/10/27/defenderui-manage-microsoft-defender-with-this-profile-based-third-party-app/ (the page text mentions a vendor Pro edition and says Pro was free until 2025 with no statement after), https://www.neoteo.com/en/how-to-optimize-windows-defender-with-defenderui (2022), https://gearupwindows.com/defenderui-a-free-program-to-manage-microsoft-defender-for-windows-11-10/ (2021).
- What: closed-source (NeoTeo: no source code, no portable version) front end for Defender settings, four profiles (recommended, interactive, aggressive, default), tabs for Basic, Advanced, ASR Rules, DefenderGuard. It changes Defender settings; it does not replace Defender.
- Limits: reviews are 2021-2022; current licensing and Windows 11 25H2 behaviour unverified; commercial vendor product line; same override and stacking risk as 1.3.
- Disposition: EXCLUDE from recommendations (closed source, stale evidence, adds a second owner of Defender settings); mention at most in the stacking warning.

### 1.5 beerisgood Windows11_Hardening
- Sources: https://github.com/beerisgood/Windows11_Hardening/blob/master/README.md (read, first ~7k chars); profile https://github.com/beerisgood (excerpt: 1,307 stars on the repo; 28 public repos; a 2026-10-18 update date from a mirror, unverified).
- What: link-collection style checklist: standard-user daily account, Smart App Control, firewall block-inbound, memory integrity, Credential Guard, Network Protection, CFA, ASR, mandatory ASLR, BitLocker with PIN, WDAC, Sysmon, etc. The README itself says Harden-Windows-Security "provides even more hardening and is better maintained", and tells readers to avoid anti-telemetry and tuning tools.
- Limits: a pointer list, not a procedure; no rollback or ordering; items are asserted, many link to Microsoft Learn (those are the usable evidence). Personal opinions in it (for example against 7-Zip, Firefox, LibreOffice) are not evidence.
- Disposition: USE as a checklist of Microsoft features to look up, cite the Microsoft pages not the list; EXCLUDE the opinion items.

### 1.6 gHacks
- The two gHacks pages above (ConfigureDefender 2018, DefenderUI 2021) are news write-ups. Reader use: dating the tools and capturing the GPO-conflict warning. Limit: 2018 and 2021 text, not current. Disposition: cite only for the GPO-conflict warning with its date.

### 1.7 howtoharden
- Source: https://howtoharden.com/guides/windows-11/ (page dated 2026-12-12, read, first ~9k chars). Editions Home to Education, 22H2-25H2. Tracks Enterprise / Consumer / Both with levels L1-L4 mapped to CIS, DISA STIG, NIST; says every setting traces to Microsoft documentation and excludes community debloat scripts. Gives an honest ceiling on telemetry: only Enterprise/Education/Server can set diagnostic data to 0; Home/Pro floor is Required; CRL/OCSP traffic cannot be disabled (it cites Microsoft Learn for each).
- Limits: unknown author and no stated testing; control listing marks ASR rules L2 and Smart App Control L2 Consumer. The guide is a catalogue, not a tested sequence. Pointers to Microsoft pages are the evidence.
- Disposition: USE for edition gating and telemetry-ceiling facts after confirming each cited Microsoft page (not yet done: UNVERIFIED claims about Policy CSP wording).

### 1.8 Palantir (Exploit Guard / ASR deployment)
- Sources: https://blog.palantir.com/assessing-the-effectiveness-of-a-new-security-data-source-windows-defender-exploit-guard-860b69db2ad2 and mirror https://devilreef.net/assessing-the-effectiveness-of-a-new-security-data-source-windows-defender-exploit-guard/ (2019; mirror read as excerpt). Repo named in the post: https://github.com/palantir/exploitguard (not fetched).
- Method: audit-only for four weeks with Windows Event Forwarding and a SIEM, then canary machines in enforce mode; they backed CFG out of system-wide enforcement after application failures and kept DEP, BottomUp ASLR, SEHOP. Applied per-application settings to browsers, Office, Acrobat first. Deployed by Active Directory Group Policy.
- ERROR/COUNTEREVIDENCE: the post says ASR event 1121 is audit and 1122 is enforcement. Microsoft's test-deployment page (https://learn.microsoft.com/en-us/defender-endpoint/attack-surface-reduction-rules-deployment-test, 2026-07-14, excerpt) says Event ID 1122 is the audit-mode event. A secondary catalogue (https://endpointweekly.com/blog/defender-asr-rules-audit-block-reference.html, 2026-08-21, excerpt) and a dev.to post quoting Microsoft (2026-11-14) give 1121 = block, 1122 = audit, 1129 = warn-mode user override, 5007 = config change, and say 1125/1126 are Network protection, and 1123/1124/1127/1128 are controlled folder access. EndpointWeekly also says Microsoft's own overview page cites "1122, 1125, 1132, 1134" for audit; I did not read that page, so that inconsistency is UNVERIFIED. Net: Palantir's mapping is reversed against Microsoft; use Microsoft's, and re-fetch https://learn.microsoft.com/en-us/defender-endpoint/event-views (my direct fetch of that URL returned 404, the correct URL is unknown) before publishing event IDs.
- Limits: 2019, enterprise GPO, Windows 10 era. Disposition: CITE the audit -> canary -> enforce method only; do not copy event IDs or the setting values.

### 1.9 ASR Control Center (airdenmark) and windowshardening.org (seen, low trust)
- https://safaia.net/airdenmark/ASR-Control-Center (a mirror of the GitHub repo, excerpt): Python GUI for ASR with profiles. Its own caveat says ASR rules are "silently ignored on Home edition". That contradicts Microsoft's ASR reference (read), which says ASR is a Defender Antivirus feature available on any edition with Defender, including Windows 11 Home, configurable by PowerShell or GPO. Counterevidence not resolved by a test: I did not run it. Treat the Home claim as disputed; the guide should say "Microsoft documents Home as supported; verify with `Get-MpPreference` after setting".
- https://www.windowshardening.org/en/topics/attack-surface-reduction (unfetched, unknown author): not used.

## 2. Microsoft and government/industry baselines

### 2.1 Microsoft Security Compliance Toolkit (SCT) with LGPO and Policy Analyzer
- Source (excerpt): https://learn.microsoft.com/en-us/windows/security/operating-system-security/device-management/windows-security-configuration-framework/security-compliance-toolkit-10 (2025-08-18 listed). Lists a Windows 11 baseline for 23H2, 24H2, 25H2 and 26H2, tools Policy Analyzer, LGPO, Set Object Security, GPO to Policy Rules. LGPO imports into local policy, so it works on non-domain machines. Policy Analyzer compares GPO sets and, per the third-party walkthrough https://www.windowshardening.org/en/blog/policy-analyzer-lgpo (2026-09-29, excerpt), also compares against effective local state including MDM-delivered values.
- Edition limit (howtoharden, citing Microsoft's baseline edition table, UNVERIFIED against the source): baselines list Pro, Enterprise, Pro Education/SE, Education; Home is not in the table. HSS's own use of LGPO means Home behaviour should be tested, not assumed.
- Contraindication (Dormann, read): the Microsoft baseline brings the 42-day password expiry and the deny-network-logon right for local accounts that blocks RDP. These are baseline contents, not tool bugs.
- Disposition: INCLUDE as the primary, tool-free path (download, review, LGPO, Policy Analyzer to see drift).

### 2.2 OSConfig
- Source (excerpt): https://learn.microsoft.com/en-us/windows-server/security/osconfig/osconfig-how-to-configure-security-baselines (2026-07-02). Documented for Windows Server 2025 only; baselines ship in the `Microsoft.OSConfig` PowerShell module and a new module version fully supersedes the old baseline. Third-party (https://patchmypc.com/blog/unlocking-osconfig-windows-server-2025/, 2024-11-14, excerpt) says some scenarios also run on Windows 11 when `dmosconfig.dll` is present and that Microsoft does not state it. I found no Microsoft page for a Windows 11 client OSConfig baseline: negative claim, UNVERIFIED beyond this search.
- Disposition: EXCLUDE for Windows 11; note it as server-only. Candidate gap: a targeted Microsoft Learn search for "OSConfig Windows 11".

### 2.3 Intune
- Source (read, via howtoharden quoting): Intune "Security Baseline for Windows 10 and later" (version 25H2 at that page's date) matches the GPO baseline minus domain-controller settings. HSS ships Intune JSON policy files (4sysops excerpt). Primary Microsoft Intune page not fetched: UNVERIFIED.
- Contraindication: a device cannot have two owners. Microsoft's Defender settings page (https://learn.microsoft.com/en-us/defender-endpoint/troubleshoot-settings, 2026-07-18, excerpt) lists precedence as Defender for Endpoint security settings management, then GPO, then Configuration Manager co-management, Configuration Manager, Intune, tenant attach, and last PowerShell `Set-MpPreference`/WMI/`MpCmdRun`. Another Microsoft page (https://learn.microsoft.com/en-us/defender-endpoint/configuration-management-reference-microsoft-defender-antivirus, 2026-03-25, excerpt) says the order is GPO over Configuration Manager over Intune over Defender for Endpoint security configuration, PowerShell, WMI, MpCmdRun. These two Microsoft orders disagree on where Intune and Defender for Endpoint sit. Both agree GPO beats Intune and local PowerShell is lowest, and both say pick one method. The first page also warns `MDMWinsOverGP` does not apply to some settings such as ASR rules on Windows 10.
- Tamper protection (https://learn.microsoft.com/en-us/defender-endpoint/tamper-protection-faq, 2026-12-05, excerpt): with it on, GPO changes to protected settings "might appear to succeed" but are blocked. So `Set-MpPreference` and GPO edits can silently not stick; use the Effective settings view or `Get-MpPreference` to read the real value.
- Disposition: INCLUDE as the single-owner rule: a managed (Intune) device should not also run HSS or a GUI front end on the same Defender settings.

### 2.4 ASR Microsoft reference
- Source (read, truncated): https://learn.microsoft.com/en-us/defender-endpoint/attack-surface-reduction-rules-reference (2026-09-09). Any edition with Defender Antivirus; local config by PowerShell or GPO. Standard-protection rules: vulnerable signed driver (`56a863a9-875e-4185-98a7-b882c64b5ce5`; stops saving drivers, does not block loading existing ones), LSASS credential stealing, WMI persistence. LSASS and Office-injection rules have no Warn mode. If LSA protection is on the LSASS rule adds nothing. Some rules need cloud protection level High or higher for alerts and pop-ups. Disposition: INCLUDE; staged rollout in audit first (https://learn.microsoft.com/en-us/defender-endpoint/attack-surface-reduction-rules-deployment-test, excerpt; also https://learn.microsoft.com/en-us/defender-endpoint/troubleshoot-asr-rules, read).
- Disruption evidence: Dormann hit Cygwin `find.exe` (impersonated system tool rule, my inference from his description: UNVERIFIED which rule) and a CFA block of `mkdir`; EndpointWeekly title references a line-of-business application broken by ASR (excerpt only).

### 2.5 App Control (WDAC): signed policy recovery
- Microsoft removal page (excerpt): https://learn.microsoft.com/en-us/windows/security/application-security/application-control/app-control-for-business/deployment/disable-appcontrol-policies (2026-11-17). Removing a signed base policy needs a signed replacement with option 6 (Enabled:Unsigned System Integrity Policy). Boot failure recovery: turn off Secure Boot in UEFI, Advanced Boot Options -> Disable Driver Signature Enforcement, then remove the policy files. Option 10 (Enabled:Boot Audit On Failure) mitigates boot-critical blocks. Tampering with or removing a signed policy "will cause a BSOD". Do not remove Windows-managed inbox policies (check `IsSystemPolicy`).
- Secondary, consistent: https://polieze.com/blog/signed-and-unsigned-app-control-policies (2026-01-06) and https://www.ctrlshiftenter.cloud/2025/08/25/mastering-app-control-for-business-part-6-sign-apply-and-remove-signed-policies/ : replacement needs the same PolicyId, equal or higher version, and `UpdatePolicySigner` pointing at the original cert; a missing `UpdatePolicySigner` leaves you unable to modify or remove the policy; if Secure Boot is toggled on a BitLocker volume you may need the recovery key. HotCakeX wiki (read) says a signed base policy cannot be removed without the certificate.
- Reader consequence: for a home or single-owner PC an unsigned audit-first policy has a normal rollback; a signed policy ties recovery to a signing certificate and UEFI/BitLocker access. Dormann recommends a signed policy; I found no evidence in what I read that he walks the reader through recovery.
- Disposition: guide should default to unsigned + audit, treat signed as expert-only with certificate backup, BitLocker key escrow and a tested replacement policy first. A test in a VM is the evidence still missing: I did not run anything.

### 2.6 CIS Benchmarks
- Source (excerpts): https://www.cisecurity.org/insights/blog/cis-benchmarks-september-2026-update : CIS Windows 11 Enterprise Benchmark v5.1.0 (Defender Antivirus recommendations removed into a separate Defender benchmark), and CIS Windows 11 STIG Benchmark v1.2.0 aligned to DISA Windows 11 STIG V2R6. CIS-CAT change log (https://ciscat-assessor.docs.cisecurity.org/en/latest/Change%20Log/) lists Windows 11 Enterprise v5.1.1 (Nov 2026) and the benchmarks page lists Windows 11 Stand-alone v5.0.1. Document access is by PDF or SecureSuite membership; automation (CIS-CAT Pro) is membership-gated: UNVERIFIED which parts are free.
- Limits: the Enterprise benchmark assumes managed settings and breaks home workflows (same class of effects as Dormann's list); the Stand-alone benchmark is the closer match for an unmanaged PC. Disposition: REFERENCE only, no copying of benchmark text; license terms not reviewed.

### 2.7 DISA STIG
- Seen only via CIS (STIG V2R6 alignment, excerpt) and Qualys notification of Server 2022 STIG releases. No DISA page fetched. Disposition: NOT checked; mention as a government baseline for managed fleets only if directly cited later. Untested.

### 2.8 ASD (Australian Signals Directorate) Essential Eight
- Excerpts only: Essential Eight maturity model pages as summarised by https://nanosolutions.io/essential-eight/user-application-hardening (maturity model dated 2023-11-27; ASD FAQ 2024-10-28); a community index lists ASD's Windows hardening pages and the Microsoft Intune repo for ACSC Windows hardening https://github.com/microsoft/Intune-ACSC-Windows-Hardening-Guidelines (via https://dcaddick.github.io/gsd_public/ASD/, 2026-02-15). The ASD Windows 11 hardening page itself not fetched. Rule worth quoting once verified: where ASD and vendor guidance conflict, the more restrictive wins (ML2+). Disposition: UNTESTED; low priority for a home-user guide.

## 3. Cross-cutting contraindications found

1. Defender settings have one owner per device. GPO beats Intune beats local PowerShell (both Microsoft orders agree on that part); front-end GUIs (ConfigureDefender, DefenderUI, ASR GUIs) write at the lowest, local level or delete policy keys. Tamper protection can block changes that look like they applied.
2. HSS is category-level apply with limited undo; take its JSON System State backup and a VM or image first; test restore before App Control.
3. Microsoft security baseline side-effects (Dormann): RDP deny, password expiry, SMB3 requirement, inactivity lock.
4. Mandatory ASLR and ASR break specific old software (UPX, Cygwin fork); per-executable mitigations and per-file ASR exclusions are the supported fix.
5. Deploying WDAC, even audit-only, can activate dormant AppLocker policy and forces PowerShell Constrained Language Mode unless script enforcement is disabled.
6. Signed App Control policy recovery needs the original signing certificate path, UEFI access and possibly the BitLocker recovery key.
7. Palantir's ASR event-ID mapping is reversed against Microsoft's.
8. Windows 11 Home: App Control policy management unsupported per Dormann; ASR on Home documented as supported by Microsoft but disputed by a third-party GUI's README.

## 4. Candidate dispositions (summary)
| Source | Disposition |
|---|---|
| Microsoft SCT + LGPO + Policy Analyzer | include, primary tool-free baseline path |
| HSS (Recommended only) | include as optional, with undo limits and backup first |
| AppControl Manager | include; unsigned + audit default; signed = expert warning |
| Dormann parts 1-2 | include as field evidence for breakage and order |
| Microsoft ASR docs + audit rollout | include |
| Palantir | method only; do not copy event IDs |
| ConfigureDefender | stacking warning only; no MAX recommendation |
| DefenderUI | exclude |
| beerisgood | checklist for Microsoft features; cite primary pages |
| howtoharden | edition/telemetry facts after verifying its Microsoft cites |
| gHacks | dated pointers only |
| OSConfig | exclude (Server 2025 only, Windows 11 unverified) |
| CIS | reference by name/version; no text copying |
| DISA STIG, ASD | untested |

## 5. Coverage ledger
| Row | State | Evidence |
|---|---|---|
| HotCakeX README | read | fetched |
| HotCakeX App Control intro wiki | read | fetched (truncated) |
| HotCakeX HSS wiki (levels, Unprotect scope) | excerpt | search excerpt only |
| HotCakeX uninstall/rollback beyond 4sysops | untested | |
| Dormann P1 | read, partial | tail unread |
| Dormann P2 | read, partial | tail unread |
| ConfigureDefender README | excerpt | |
| DefenderUI | excerpt | secondary reviews only; vendor page not fetched |
| beerisgood README | read, partial | |
| gHacks | excerpt | |
| howtoharden Windows 11 | read, partial | |
| Palantir | excerpt | |
| MS ASR reference | read, partial | |
| MS ASR monitoring page | read | |
| MS ASR events page | untested | direct URL 404 |
| MS signed-policy removal page | excerpt | |
| MS policy-signing considerations page | untested | direct URL 404 |
| MS SCT page | excerpt | |
| OSConfig Windows 11 client | untested | negative claim only |
| Intune baseline primary page | untested | |
| Defender precedence/tamper pages | excerpt | two Microsoft pages disagree on one ordering detail |
| CIS | excerpt | |
| DISA STIG | untested | |
| ASD Essential Eight | excerpt | |
| Any empirical test (VM) of any claim | none | no commands run on a live system |

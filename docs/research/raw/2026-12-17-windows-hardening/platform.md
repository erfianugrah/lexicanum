# Windows 11 hardening: platform notes (lexicanum#178)

Gathered 2026-12-17/18 by a research worker. Doc-only: nothing here was run on a Windows machine
(no live changes allowed). Every row is "doc-verified" (read in a fetched page this session) or
"secondary" (non-Microsoft page) or "not fetched". Brief excerpts only.

## Coverage ledger

| Topic | Primary MS source read? | Status |
|---|---|---|
| Win10 end of support / ESU | yes (support page) | checked |
| Win11 release family / lifecycle dates | partial: MS lifecycle page via search snippet (en-gb) | checked, dates from snippet |
| Secure Boot cert expiry | yes (KB5062710 page, Learn key-mgmt page) | checked |
| Secure Boot + TPM requirements | partial (Learn BitLocker page; Win11 requirements page 403) | partly read |
| Device Encryption vs BitLocker | yes via search snippet of MS page; direct fetch 403/404 | checked via snippet |
| HVCI / memory integrity | yes (Learn, updated 2026-11-17) | checked |
| Smart App Control / SmartScreen | yes (FAQ + App & browser control page) | checked, contradiction found |
| UAC | yes (Learn) | checked |
| RDP / NLA | yes (Learn) | checked |
| Firewall | yes (Learn overview only) | commands not verified from MS |
| Windows Hello | yes (Learn WHfB overview; consumer page not read) | partly |
| Backups / recovery | no primary; only secondary blogs | GAP |
| App Control for Business | landing page only (nav stub) | GAP |
| Standard-account vs admin guidance (primary) | UAC page only | partly |

## Lifecycle

- Windows 10 support ended 2025-10-14: "technical assistance, feature updates and security updates is
  no longer provided". Consumer ESU "can protect your Windows 10 device till October 12, 2027".
  Microsoft 365 Apps on Win10 get security updates to 2028-10-10.
  https://support.microsoft.com/en-us/windows/windows-10-support-ends-on-october-14-2025-2ca8b313-1946-43d3-b55c-2b95b107f281
  (page cache dated 2025-10-14; ESU date is as printed there, re-check before publishing).
- Win11 Home/Pro, Modern Lifecycle Policy. From the MS lifecycle page (en-gb rendering, via search snippet):
  26H2 start 2026-09-29, end 2028-10-10; 26H1 2026-02-10 to 2028-03-15; 25H2 2025-09-30 to 2027-10-13;
  24H2 2024-10-01 to 2026-10-14 (so 24H2 Home/Pro is already out of support as of 2026-12-17).
  https://learn.microsoft.com/en-gb/lifecycle/products/windows-11-home-and-pro
  Caveat: the en-us fetch rendered the table with no dates; the dates come from the en-gb search snippet.
  A secondary blog gives 26H1 Home/Pro end as March 14, 2028 (vs MS 3/15/2028 06:59:59 UTC = March 14 PT): same date, time zone.
  Caveat: Learn release-information page fetch returned a stale 22621 (22H2) table; do not cite for current builds.
- Counter-evidence/risk: 26H1 is a hardware-gated release (build 28000 seen in a secondary source); do not
  tell a reader on 24H2/25H2 to "update to 26H1" without checking eligibility. Not verified from MS.

## Secure Boot certificates (2011 CAs expire 2026)

- KB5062710 table: Microsoft Corporation KEK CA 2011 expires 2026-06-24 (-> KEK 2K CA 2023);
  Microsoft Windows Production PCA 2011 expires 2026-10-19 (-> Windows UEFI CA 2023);
  Microsoft UEFI CA 2011 expires 2026-06-27 (-> Microsoft UEFI CA 2023 and Option ROM UEFI CA 2023).
  https://support.microsoft.com/en-us/topic/windows-secure-boot-certificate-expiration-and-ca-updates-7ff40d33-95dc-4c3c-8725-a9b95457578e
- Consequence per MS: devices without the 2023 certs "will continue to start and operate normally" but
  "will no longer be able to receive new security protections for the early boot process" (boot manager,
  DB/DBX, revocations); may affect "BitLocker hardening or third-party bootloaders".
  Today is after the first expiries (2026-06) and the Windows PCA 2011 date (2026-10-19) has passed too:
  the guide should say "check status", not "will expire".
- Read-only checks (secondary sources; MS sample inventory script uses the same calls):
  `Confirm-SecureBootUEFI` (True/False/error if legacy BIOS);
  `Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\Servicing -Name UEFICA2023Status`
  (values NotStarted / InProgress / Updated per woshub, secondary);
  `[System.Text.Encoding]::ASCII.GetString((Get-SecureBootUEFI db).bytes) -match 'Windows UEFI CA 2023'`
  (sysprobs cites KB5025885; True = cert in DB, does not prove the boot manager is 2023-signed);
  events 1801/1808 in the System log.
  MS sample script: https://support.microsoft.com/en-us/servicing/os/windows/2025/11/sample-secure-boot-inventory-data-collection-script
  Secondary: https://woshub.com/updating-uefi-secure-boot-certificates-windows-faq/ , https://sysprobs.com/secure-boot-certificate-2023-check
- Not verified: whether the guide should recommend a firmware (BIOS) update first; MS says "many OEMs provide
  firmware updates when needed" only. Do not tell readers to edit the registry to force the update without reading
  the MS IT-pro guidance (not fetched).
- Consequence to test: updating DB/boot manager can trigger a BitLocker recovery prompt on some firmware (not
  verified in a fetched page; flag as untested, keep recovery key available first).

## Secure Boot, TPM and BitLocker prerequisites

- Learn BitLocker page: with TPM 1.2+ integrity checks; "TPM 2.0 is not supported in Legacy and CSM modes";
  must be native UEFI; "For added security, enable the secure boot feature". Without TPM, a startup key or password;
  password option "isn't secure... discouraged and disabled by default".
  https://learn.microsoft.com/en-us/windows/security/operating-system-security/data-protection/bitlocker/
- Hardware-accelerated BitLocker "Starting from Windows 25H2 and 24H2 with September update" (same page).
- Win11 system requirements page: fetch returned 403, not read. Cite from memory only after a re-fetch.
- Device Encryption support check (MS page snippet): System Information "Device Encryption Support" values:
  Meets prerequisites / TPM is not usable / WinRE is not configured / PCR7 binding is not supported
  ("Secure Boot is disabled ... or you have peripherals connected ... during boot").

## Device Encryption vs BitLocker (Home / Pro)

- MS: Device Encryption "enables BitLocker encryption automatically for the Operating System drive and fixed drives";
  on first sign-in with a Microsoft or work/school account it turns on and a recovery key is attached to that account;
  "If you're using a local account, Device Encryption isn't turned on automatically."
  BitLocker Drive Encryption is "available on Windows Pro, Enterprise, or Education"; Device Encryption on a wider
  range incl. Home. Manual toggle: Settings > Privacy & security > Device encryption, as admin.
  https://support.microsoft.com/en-us/windows/security/encryption/device-encryption-in-windows (search snippet; direct fetches 403/404)
- Learn: when BitLocker is enabled during OOBE with a Microsoft account, the recovery password is saved to that account automatically.
- Secondary claim (eylenburg comparison page, 2026-10-22): on Home the recovery key cannot be kept local-only; Pro with a
  local account and manual BitLocker can. Not MS-verified; present as "reported".
- Consequence to test: recovery key is the only recovery path after firmware/Secure Boot changes; confirm the key is
  retrievable (account.microsoft.com/devices/recoverykey) BEFORE changing Secure Boot/TPM/BIOS settings.
  Read-only check: `manage-bde -status` (admin), `Get-BitLockerVolume` (Pro/Ent only, module may be absent on Home).
  These commands are from memory (recalled); MS pages for them were not fetched.

## Memory integrity (HVCI)

- Learn (updated 2026-11-17): "Memory integrity is enabled by default on many new Windows 11 devices that meet hardware and
  compatibility requirements. Microsoft is also expanding enablement to eligible existing Windows 11 devices... Existing explicit
  user or administrator settings are respected."
- Warning: "Some applications and hardware device drivers may be incompatible... may result in a boot failure (blue screen)".
- UI path: Windows Security > Device security > Core isolation details > Memory integrity. Windows Security warns when off (22H2+).
- Read-only verification (Learn): `Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\Microsoft\Windows\DeviceGuard`;
  SecurityServicesConfigured containing 2 and SecurityServicesRunning containing 2 = memory integrity configured/running;
  VirtualizationBasedSecurityStatus 2 = enabled and running (1 = enabled, not running). Also msinfo32 System Summary.
- Recovery: from WinRE, `reg add "HKLM\SYSTEM\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity" /v Enabled /t REG_DWORD /d 0 /f`;
  UEFI-locked setting needs Secure Boot disabled to recover.
  https://learn.microsoft.com/en-us/windows/security/hardware-security/enable-virtualization-based-protection-of-code-integrity
- Perf note from the page: Kaby Lake+/Zen 2+ have MBEC/GMET; older CPUs use emulation (Restricted User Mode) "with a bigger impact on performance".
- Gap: the page text does not describe how to list incompatible drivers (Windows Security "Review incompatible drivers" flow); not verified here.
  Consequence to test: toggling it on a machine with old anti-cheat/virtualisation/audio drivers; reboot required.

## UAC, standard account, Windows Hello

- UAC "is enabled by default"; "allows all users to sign in... using a standard user account". Consent prompt then runs with admin token.
  https://learn.microsoft.com/en-us/windows/security/application-security/application-control/user-account-control/
  Note: the page's edition table lists Pro/Enterprise/Education only; Home is not listed. Counter-evidence: UAC runs on Home in practice
  (recalled, untested here); do not repeat the table as "Home has no UAC".
- Standard-account-as-daily-driver: only the UAC page above supports it; no separate MS page fetched. Consequence to test: installers and
  some drivers need an admin credential prompt; keep one separate admin account with a strong password.
- Windows Hello (Learn WHfB overview): key-based, "no symmetric secret (password) which can be stolen from a server or phished"; PIN/face/fingerprint;
  FIDO/WebAuthn for sites. Consumer-facing MS page not fetched; the overview is the enterprise one.
  https://learn.microsoft.com/en-us/windows/security/identity-protection/hello-for-business/

## Firewall, NLA, RDP

- Windows Firewall: "enabled by default on all Windows editions", host-based two-way filtering.
  https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/
  Verification commands (`Get-NetFirewallProfile`) are recalled, not from a fetched page.
- RDP: "Windows Home editions can't serve as Remote Desktop hosts"; enabling "opens a port on your PC"; NLA "recommended for most
  environments... keep NLA enabled whenever possible"; for outside access MS suggests "port forwarding or... a VPN" (guide should
  prefer VPN and never forward 3389; that preference is the author's, not MS's wording).
  https://learn.microsoft.com/en-us/windows-server/remote/remote-desktop-services/clients/remote-desktop-allow-access
- Consequence to test: disabling NLA breaks nothing on modern clients but allows pre-auth session setup; leaving RDP off on a
  laptop that roams to public networks removes the listening port. Read-only check (recalled): `Get-NetTCPConnection -LocalPort 3389` and
  registry `HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server` value fDenyTSConnections (1 = off).

## SmartScreen vs Smart App Control vs App Control

- SmartScreen = "Reputation-based protection" toggles (Check apps and files, SmartScreen for Edge, ...). Smart App Control = separate allow-by-prediction-or-signature gate.
  https://support.microsoft.com/en-us/topic/8f68fb65-ebb4-3cfb-4bd7-ef0f376f3dc3
- SAC FAQ (page dated 2026-12-01): cloud reputation, else valid signature, else unsigned = untrusted = blocked; "no way to bypass... for individual apps";
  off for enterprise-managed devices, Developer Mode, S mode, and when optional diagnostic data was off at setup (needs reset and
  "Send optional diagnostic data").
  https://support.microsoft.com/en-us/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003
- CLEAN-INSTALL EXCEPTION, CONTRADICTION: the FAQ says "Recent Windows updates allow Smart App Control to be enabled without requiring a clean installation".
  The App & browser control page (fetched same session) still says "Smart App Control can be used on new Windows 11 installs only" and that after an
  update-delivered device "you won't be able to turn it on unless you reset your PC or re-install Windows"; and evaluation mode cannot be re-entered
  without reinstall/reset. Secondary reports date the change: Feb 2026 (Neowin), March 2026 KB5079391 (one blog), 14 April 2026 KB5083769 with builds
  26100.8116 / 26200.8116 / 28000.1896 (windowsforum, citing ElevenForum). KB numbers conflict across secondary sources: not verified from MS.
  Guide rule: check the toggle on the machine (Windows Security > App & browser control > Smart App Control settings); treat the FAQ as newer.
  Evaluation mode is still tied to fresh/reset install (secondary).
- Consequence to test: SAC blocks unsigned tools (dev builds, older drivers' installers, portable utilities); no per-app allow, so a block means
  turn it off. Secondary report of Steam games/VC++ redistributable blocks (MakeUseOf via windowsforum), unverified.
- App Control for Business (WDAC): Learn landing page fetched as nav stub only; policy modes (audit/enforce, signed policies) appear in its menu.
  For a home guide it is an enterprise tool; not researched further. GAP.

## Backups and recovery (no primary source read)

- Only secondary sources (cloudhouse, tutorialkart, backupkit 2026-11-13): Windows Backup app (folders, settings, app list, credentials; OneDrive-linked),
  File History, System Restore, System Image (Backup and Restore (Windows 7), still present), recovery drive / Reset this PC.
  backupkit: system image restore "wipes first" and was not restore-tested by them. Windows Backup does not restore apps' data fully (backupkit says
  "apps and settings" were not restored as with an image; secondary).
  Rule for the guide: OneDrive/sync is "not the same as a full backup" (tutorialkart); keep one offline copy; test a restore of one file.
- Needed before publishing: MS support pages for Windows Backup, Recovery Drive, System Restore. Not fetched.

## Fetch failures / not read

- 403: support.microsoft.com Win11 system requirements; device-encryption direct URLs (a different URL form worked via search snippet only).
- Stale: Learn Windows 11 release-information page (22621 table only).
- Prior-history lookup (memledger) found only sibling sessions of this same task and an unrelated Aug 2026 note on the Secure Boot status app; nothing reusable.

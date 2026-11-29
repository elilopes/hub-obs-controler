# OAuth credentials recovery and key management

The Hub stores OAuth tokens and session data in an AES-256-GCM encrypted file. The key is separate from the file. Do not store both in the same backup or repository.

## Verify a store
Set `OAUTH_TOKEN_ENCRYPTION_KEY` in the shell environment (not in the repository), then:
```bash
node server/oauth-key-tool.mjs verify ./data/oauth-sessions.enc
```

## Encrypted backup
Verify first, then copy the encrypted envelope:
```bash
node server/oauth-key-tool.mjs backup ./data/oauth-sessions.enc /secure-backup/oauth-sessions.enc
```
The destination must be protected storage. Separately back up the 32-byte key in a password manager or secrets vault. Never place key and backup together.

## Rotate encryption key
1. Take and verify an encrypted backup and secure key backup.
2. Set old key in `OAUTH_TOKEN_ENCRYPTION_KEY` and new 32-byte hex key in `OAUTH_TOKEN_ENCRYPTION_KEY_NEW`.
3. Run `node server/oauth-key-tool.mjs rotate ./data/oauth-sessions.enc`. The utility decrypts in memory and atomically replaces the file with a new AES-GCM envelope.
4. Update the server secret to the new key and restart. Verify with the tool using the new key, then check OAuth account status in the Hub.
5. Retain the old key only until verification and rollback window ends, then destroy it securely.

Generate keys with `openssl rand -hex 32` or PowerShell:
```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

## Lost key / password reset
If the encryption key is lost, the encrypted session store cannot be decrypted; there is no backdoor or key recovery mechanism. Restore both the encrypted store and its matching key from independent backups. If neither key nor matching backup exists, delete the unusable store, generate a new key and reconnect accounts via the provider's official OAuth consent flow.

The Hub does not collect or recover third-party passwords. Official account recovery links:
- Google: https://accounts.google.com/signin/recovery
- Twitch: https://www.twitch.tv/user/account-recovery
- Discord: https://discord.com/login (use Forgot your password?)

## Operational safeguards
- Restrict shell access, permissions and backup destinations.
- Use HTTPS, persistent storage and a single server instance (the file store is not multi-instance safe).
- Do not print token contents or encryption keys in logs.
- Provider authorization, granted scopes and account verification remain subject to each provider's developer policies and review.

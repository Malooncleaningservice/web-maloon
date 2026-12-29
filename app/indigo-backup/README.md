# Indigo nightly backup

Dumps Indigo's MySQL database, encrypts it with [age](https://age-encryption.org), and uploads it to storage at a different provider. It runs inside Indigo's Railway project because the database has no public address.

## Railway service settings

- Root directory: `app/indigo-backup`
- Cron schedule: `0 8 * * *` (UTC)
- Restart policy: never

| Variable | Value |
|---|---|
| `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE` | References to the `MySQL` service |
| `AGE_RECIPIENT` | Public key, starting `age1pq1`. The private key must never be stored in Railway or this repo |
| `BACKUP_REMOTE` | rclone destination, such as `backup:bucket-name` |
| `RCLONE_CONFIG_BACKUP_*` | rclone settings for the `backup` remote |
| `KEEP_DAYS` | Optional, default 90. Older copies are removed only after a verified upload |

## Restore

Needs age 1.3 or newer (`brew install age`).

```bash
age -d -i private-key.txt indigo-DATE.sql.gz.age | gunzip | mysql -h HOST -u USER -p DATABASE
```

Restoring replaces the tables in the target database, so restore into an empty one first.

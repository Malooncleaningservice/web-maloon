FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends mysql-client-8.0 age rclone ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY backup.sh /usr/local/bin/backup.sh
CMD ["/usr/local/bin/backup.sh"]

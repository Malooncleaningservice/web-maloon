# Ubuntu's own packages are too old: its age can't use the post-quantum key in
# AGE_RECIPIENT, and with its rclone Cloudflare R2 rejected the first upload
# attempt with "501 Not Implemented".
FROM golang:1.27 AS tools
ENV CGO_ENABLED=0
RUN go install filippo.io/age/cmd/age@v1.4.0 \
 && go install github.com/rclone/rclone@v1.76.1

FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends mysql-client-8.0 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=tools /go/bin/age /go/bin/rclone /usr/local/bin/
COPY backup.sh /usr/local/bin/backup.sh
CMD ["/usr/local/bin/backup.sh"]

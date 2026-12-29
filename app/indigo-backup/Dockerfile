# Ubuntu's own age package is too old for the post-quantum key in AGE_RECIPIENT.
FROM golang:1.27 AS age
RUN CGO_ENABLED=0 go install filippo.io/age/cmd/age@v1.4.0

FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends mysql-client-8.0 rclone ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=age /go/bin/age /usr/local/bin/age
COPY backup.sh /usr/local/bin/backup.sh
CMD ["/usr/local/bin/backup.sh"]

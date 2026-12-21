FROM alpine:3.20
RUN apk add --no-cache openssh-server bash coreutils procps shadow && \
    mkdir -p /run/sshd /root/.ssh && \
    chmod 700 /root/.ssh && \
    ssh-keygen -A && \
    printf '\nPermitRootLogin yes\nPasswordAuthentication no\nPubkeyAuthentication yes\nUsePAM no\nLogLevel VERBOSE\n' >> /etc/ssh/sshd_config
EXPOSE 22
CMD ["sleep", "infinity"]

# launchpad-api: Python (standard library only), plus git for REPO_DIR.
FROM python:3.13-alpine
RUN apk add --no-cache tzdata git openssh-client
WORKDIR /app
COPY server.py .
CMD ["python", "-u", "server.py"]

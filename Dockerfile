# StudyFlow for free online hosting (Render). Data is kept safe by Litestream (see deploy/).
FROM python:3.12-slim

ARG LITESTREAM_VERSION=0.3.13
ADD https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-v${LITESTREAM_VERSION}-linux-amd64.tar.gz /tmp/litestream.tar.gz
RUN tar -C /usr/local/bin -xzf /tmp/litestream.tar.gz && rm /tmp/litestream.tar.gz

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 STUDYFLOW_DB=/data/studyflow.db TZ=Asia/Kolkata
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
RUN chmod +x deploy/*.sh && mkdir -p /data

EXPOSE 10000
CMD ["sh", "/app/deploy/start.sh"]

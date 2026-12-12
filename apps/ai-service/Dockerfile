# Dibangun dari akar repo (butuh data-science/ untuk model peramalan):
#   docker build -f apps/ai-service/Dockerfile .
FROM python:3.12-slim
WORKDIR /srv
COPY apps/ai-service/requirements.txt ai-service/requirements.txt
RUN pip install --no-cache-dir -r ai-service/requirements.txt
# Hanya bagian DS yang dipakai saat inferensi: kode model, parameter juara, kalender libur.
COPY data-science/scripts data-science/scripts
COPY data-science/hasil/models data-science/hasil/models
COPY data-science/dataset/referensi data-science/dataset/referensi
COPY apps/ai-service/app ai-service/app
COPY apps/ai-service/data ai-service/data
ENV DS_DIR=/srv/data-science PYTHONUNBUFFERED=1
WORKDIR /srv/ai-service
EXPOSE 8001
USER nobody
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]

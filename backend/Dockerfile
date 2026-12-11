FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-cache-dir .

RUN useradd --create-home app
USER app

EXPOSE 8000
# Migrate on start, then serve. Ingestion runs as a separate scheduled job:
#   weather-backend ingest forecast
CMD ["sh", "-c", "weather-backend migrate && weather-backend serve --host 0.0.0.0 --port 8000"]

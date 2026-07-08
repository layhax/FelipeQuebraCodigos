# Dockerfile para executar o bot de denúncias no Railway com Puppeteer.
# Baseado em Node.js slim com instalação do Chromium e bibliotecas necessárias.

FROM node:20-slim

# Instalar dependências do sistema necessárias para o Chromium.
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxrandr2 \
    libxss1 \
    libxtst6 \
    xdg-utils \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*

# Configurar variáveis de ambiente para que o Puppeteer não tente baixar o Chromium
# e utilize o binário instalado pelo sistema.
ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

# Criar diretório de trabalho
WORKDIR /usr/src/app

# Copiar e instalar dependências do projeto
COPY package.json .
RUN npm install --omit=dev

# Copiar todo o código fonte
COPY . .

# Comando padrão para iniciar o bot
CMD ["npm", "start"]
FROM ubuntu:26.04
EXPOSE 2000

USER root

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && \
    apt-get install -y --no-install-recommends adduser apt-utils build-essential software-properties-common wget gnupg bzip2 git curl && \
    apt-get install -y libgbm-dev libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 libexpat1 libfontconfig1 libgcc1 libappindicator3-1 libgdk-pixbuf-2.0-0 libglib2.0-0 libgtk-3-0 libnspr4 libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 libxrandr2 libxrender1 libxss1 libxtst6 ca-certificates fonts-liberation libnss3 lsb-release xdg-utils && \
    rm -rf /var/lib/apt/lists/* /var/cache/apt/*

RUN adduser --disabled-password --gecos "" jsreport

# chromium from the xtradeb ppa, ubuntu itself ships chromium only as a snap, which does not work in docker
# the build fails if the browser is missing, a sustained ppa outage will still prevent a successful build
RUN add-apt-repository --no-update -y ppa:xtradeb/apps && \
    apt-get -o Acquire::Retries=5 update --error-on=any && \
    apt-get -o Acquire::Retries=5 install -y chromium chromium-common && \
    test -x /usr/bin/chromium && \
    /usr/bin/chromium --version && \
    apt-get install -y xfonts-base xfonts-75dpi fonts-ipafont-gothic fonts-wqy-zenhei fonts-thai-tlwg fonts-kacst && \
    rm -rf /var/lib/apt/lists/* /var/cache/apt/*

RUN mkdir -p /app
RUN chown -R jsreport:jsreport /app
RUN rm -rf /tmp/*

USER jsreport:jsreport

ENV NVM_DIR=/home/jsreport/.nvm
ENV NODE_MAJOR=26

# node, the latest release of the major version, linked to a fixed path because the exact version isn't known here
RUN curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash && \
    /bin/bash -c "source $NVM_DIR/nvm.sh && nvm install $NODE_MAJOR && nvm use --delete-prefix $NODE_MAJOR && ln -s \$(nvm_version_path \$(nvm version $NODE_MAJOR)) $NVM_DIR/current"

ENV PATH=$NVM_DIR/current/bin:$PATH
ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV WORKDIR=/app
ENV PUPPETEER_CACHE_DIR=/app/.puppeteer-cache

WORKDIR $WORKDIR

COPY --chown=jsreport:jsreport packages/worker /app

RUN npm install --loglevel verbose --omit=dev && \
    npm cache clean --force && \
    rm -rf /tmp/*

ENV chrome_launchOptions_executablePath=/usr/bin/chromium

CMD ["node", "server.js"]

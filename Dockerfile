FROM activepieces/activepieces:0.95.0@sha256:bd0e6e935689f8a644a912db9511c2d71b944d90a15e128b1eff7535eb1adf39 AS base
# Use the same framework as the API and the worker. Never copy the controller's secrets.
WORKDIR /usr/src/app/packages/pieces/custom/fileferry
RUN mkdir -p node_modules/@activepieces && ln -s /usr/src/app/packages/pieces/framework node_modules/@activepieces/pieces-framework

FROM base AS build
WORKDIR /opt/compiler
COPY package*.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
WORKDIR /usr/src/app/packages/pieces/custom/fileferry
COPY package.json tsconfig.json ./
COPY scripts/package.cjs scripts/
COPY src src/
RUN node /opt/compiler/node_modules/typescript/bin/tsc --typeRoots /opt/compiler/node_modules/@types && NODE_PATH=/opt/compiler/node_modules node scripts/package.cjs
COPY test test/
RUN node --test test/*.test.cjs

FROM scratch AS artifact
COPY --from=build /usr/src/app/packages/pieces/custom/fileferry/dist/ /

FROM base AS local
COPY package.json ./
COPY --from=build /usr/src/app/packages/pieces/custom/fileferry/dist ./dist
WORKDIR /usr/src/app

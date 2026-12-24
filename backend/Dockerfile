FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml .
# The libraries are a layer of their own, so a change in the code does not download them again.
RUN mvn -B -ntp -q -DskipTests -Dspring-boot.repackage.skip=true package
COPY src ./src
RUN mvn -B -ntp -Pfast-start -DskipTests package \
    && java -Djarmode=tools -jar target/tradeflow-backend.jar extract --destination /app

# Java 25 runs the Java 17 code and can also keep linked classes, which nearly halves the start.
FROM eclipse-temurin:25-jre-alpine AS runtime
WORKDIR /app
RUN apk upgrade --no-cache \
    && addgroup -S tradeflow \
    && adduser -S -G tradeflow -H tradeflow
COPY --from=build /app/lib ./lib
COPY --from=build /app/tradeflow-backend.jar .

# Runs the server once against an empty throwaway database and records the classes it loads.
# The real server reads that record instead of working it out again on a small CPU at every start.
# The database and its keys exist only while this step runs and are not in the final image.
FROM runtime AS training
RUN apk add --no-cache postgresql16
COPY train.sh /tmp/train.sh
RUN sed -i 's/\r$//' /tmp/train.sh && sh /tmp/train.sh

FROM runtime
COPY --from=training /app/app.aot .
USER tradeflow
EXPOSE 8080

# Half of the memory for the heap leaves room for classes, threads and buffers on a 512 MB host.
# The recorded classes load only with a known collector and a first heap that has room for them.
ENTRYPOINT ["java", "-XX:AOTCache=/app/app.aot", "-Dspring.aot.enabled=true", "-XX:TieredStopAtLevel=1", "-XX:+UseSerialGC", "-XX:InitialRAMPercentage=25.0", "-XX:MaxRAMPercentage=50.0", "-jar", "/app/tradeflow-backend.jar"]

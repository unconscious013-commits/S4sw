#!/bin/sh
# Minimal Gradle wrapper launcher. Downloads gradle-wrapper.jar on first run if missing.
APP_HOME=$(cd "$(dirname "$0")" && pwd -P)
JAR="$APP_HOME/gradle/wrapper/gradle-wrapper.jar"
if [ ! -f "$JAR" ]; then
  URL="https://raw.githubusercontent.com/gradle/gradle/v8.7.0/gradle/wrapper/gradle-wrapper.jar"
  echo "Downloading gradle-wrapper.jar..."
  if command -v curl >/dev/null 2>&1; then curl -fsSL "$URL" -o "$JAR"
  elif command -v wget >/dev/null 2>&1; then wget -q "$URL" -O "$JAR"
  else echo "curl or wget is required" >&2; exit 1; fi || { rm -f "$JAR"; echo "Download failed" >&2; exit 1; }
fi
if [ -n "$JAVA_HOME" ] && [ -x "$JAVA_HOME/bin/java" ]; then JAVACMD="$JAVA_HOME/bin/java"; else JAVACMD=java; fi
exec "$JAVACMD" -Dorg.gradle.appname=gradlew -classpath "$JAR" org.gradle.wrapper.GradleWrapperMain "$@"

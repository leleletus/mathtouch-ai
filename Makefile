# MathTouch AI — tareas habituales. `make` sin argumentos muestra la ayuda.

ANDROID_SDK ?= $(HOME)/Android/Sdk
PY          := venv/bin/python
APK         := android/app/build/outputs/apk/debug/app-debug.apk

export ANDROID_HOME     := $(ANDROID_SDK)
export ANDROID_SDK_ROOT := $(ANDROID_SDK)

.DEFAULT_GOAL := help
.PHONY: help setup dev web build test e2e check models android-debug android-install android-run emulator clean

help: ## Muestra esta ayuda
	@awk 'BEGIN {FS = ":.*## "} /^[a-z0-9-]+:.*## / {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## Instala dependencias (Node y, para entrenar modelos, Python)
	npm install
	npx playwright install chromium
	test -d venv || python3 -m venv venv
	venv/bin/pip install -q -r ml/requirements.txt

dev: ## Abre la app en el navegador con recarga en vivo (http://localhost:5173)
	npm run dev

web: dev ## Igual que `make dev`: la versión web para laptop

build: ## Compila la app web en dist/ (se puede subir a cualquier hosting estático)
	npm run build

test: ## Pruebas unitarias y de paridad con los modelos (rápidas)
	npm test

e2e: build ## Pruebas en un navegador real (HANDS_DIR=carpeta para probar el modo manos)
	npm run e2e

check: test e2e ## Todas las pruebas

models: ## Reentrena todos los modelos y regenera los ONNX y los informes
	$(PY) -m ml.adaptive.train
	$(PY) -m ml.adaptive.evaluate
	$(PY) -m ml.digits.train

android-debug: ## Compila el APK de pruebas
	npm run build
	npx cap sync android
	cd android && ./gradlew assembleDebug
	@ls -lh $(APK)

android-install: android-debug ## Compila e instala el APK en el teléfono conectado por USB
	adb install -r $(APK)

android-run: android-install ## Compila, instala y abre la app en el teléfono
	adb shell am start -n ai.mathtouch.app/.MainActivity

emulator: ## Arranca el emulador de pruebas (AVD "mathtouch_test"); después usa `make android-run`
	$(ANDROID_SDK)/emulator/emulator -avd mathtouch_test -gpu host -camera-front emulated

clean: ## Borra lo que se puede regenerar (dist y compilación de Android)
	rm -rf dist android/app/build android/build android/app/src/main/assets/public

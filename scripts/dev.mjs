import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import {
    REPO_ROOT,
    assertPortAvailable,
    attachPrefixedLogs,
    checkJava,
    checkMaven,
    checkTcpReachable,
    findNewestMtimeMs,
    killProcessTree,
    loadRuntimeEnv,
    runMaven,
    validateBackendEnv,
} from './lib.mjs';

const args = new Set(process.argv.slice(2));
const backendOnly = args.has('--backend-only');
const frontendOnly = args.has('--frontend-only');
const buildOnly = args.has('--build-only');
const forceRebuild = args.has('--rebuild');

const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
const BACKEND_JAR = path.join(BACKEND_DIR, 'target', 'tradeflow-backend.jar');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const VITE_BIN = path.join(FRONTEND_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
const FRONTEND_PORT = 5173;

function assertFrontendDependencies() {
    if (!fs.existsSync(VITE_BIN) || !fs.existsSync(path.join(FRONTEND_DIR, 'node_modules', 'react'))) {
        throw new Error(
            'Missing frontend Node.js dependencies in frontend/node_modules.\n'
            + 'Run "npm --prefix frontend ci" (or "npm --prefix frontend install") and retry.'
        );
    }
}

async function ensureBackendJar() {
    const newestSource = findNewestMtimeMs([
        path.join(BACKEND_DIR, 'pom.xml'),
        path.join(BACKEND_DIR, 'src', 'main'),
    ]);
    const jarExists = fs.existsSync(BACKEND_JAR);
    const jarMtime = jarExists ? fs.statSync(BACKEND_JAR).mtimeMs : 0;

    if (!forceRebuild && jarExists && newestSource <= jarMtime) {
        console.log('[tradeflow] Backend package is up to date (backend/target/tradeflow-backend.jar).');
        return;
    }

    console.log('[tradeflow] Building backend Spring Boot JAR...');
    await runMaven(['-f', 'backend/pom.xml', '-B', 'package', '-DskipTests'], {
        cwd: REPO_ROOT,
        prefix: '[build]',
    });
    if (!fs.existsSync(BACKEND_JAR)) {
        throw new Error('Backend build completed but backend/target/tradeflow-backend.jar was not produced.');
    }
}

async function waitForBackendReady(child, port, exitState) {
    const healthUrl = `http://127.0.0.1:${port}/actuator/health`;
    const statusUrl = `http://127.0.0.1:${port}/api/v1/status`;
    const deadline = Date.now() + 90_000;

    while (Date.now() < deadline) {
        if (exitState.exited) {
            throw new Error(
                `Backend exited unexpectedly before becoming ready (${exitState.reason}). `
                + 'Review the [backend] log output above for details.'
            );
        }
        try {
            const healthRes = await fetch(healthUrl, { signal: AbortSignal.timeout(2000) });
            if (healthRes.ok) {
                const body = await healthRes.json().catch(() => null);
                if (body?.status === 'UP') {
                    const statusRes = await fetch(statusUrl, { signal: AbortSignal.timeout(2000) });
                    if (statusRes.ok) {
                        return;
                    }
                }
            }
        } catch {
            // Backend is still starting up.
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
    }
    throw new Error(`Backend did not report UP on ${healthUrl} within 90 seconds.`);
}

async function waitForFrontendReady(child, port, exitState) {
    const url = `http://localhost:${port}/`;
    const deadline = Date.now() + 30_000;

    while (Date.now() < deadline) {
        if (exitState.exited) {
            throw new Error(
                `Frontend dev server exited unexpectedly (${exitState.reason}). `
                + 'Review the [frontend] log output above for details.'
            );
        }
        // Vite binds one address of "localhost", which can differ from the one fetch picks.
        for (const host of ['localhost', '127.0.0.1', '[::1]']) {
            try {
                const res = await fetch(`http://${host}:${port}/`, { signal: AbortSignal.timeout(1500) });
                if (res.ok) {
                    return;
                }
            } catch {
                // Vite is still binding, or uses another of these addresses.
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Frontend dev server did not respond on ${url} within 30 seconds.`);
}

async function runBuildOnly() {
    const javaMajor = checkJava(17);
    const mavenInfo = checkMaven();
    assertFrontendDependencies();
    console.log(`[tradeflow] Prerequisites verified: Java ${javaMajor}, ${mavenInfo}`);
    console.log('[tradeflow] Building desktop and backend modules...');
    await runMaven(['-B', 'package', '-DskipTests'], { cwd: REPO_ROOT, prefix: '[maven]' });
    console.log('[tradeflow] Building frontend production bundle...');
    const res = process.platform === 'win32'
        ? spawnSync('cmd.exe', ['/d', '/c', 'npm', '--prefix', 'frontend', 'run', 'build'], {
            cwd: REPO_ROOT,
            stdio: 'inherit',
        })
        : spawnSync('npm', ['--prefix', 'frontend', 'run', 'build'], {
            cwd: REPO_ROOT,
            stdio: 'inherit',
        });
    if (res.status !== 0) {
        throw new Error(`Frontend build failed (exit ${res.status}).`);
    }
    console.log('[tradeflow] Workspace build completed cleanly.');
}

async function main() {
    if (backendOnly && frontendOnly) {
        throw new Error('Cannot combine --backend-only and --frontend-only.');
    }
    if (buildOnly) {
        await runBuildOnly();
        return;
    }

    const runBackend = !frontendOnly;
    const runFrontend = !backendOnly;

    let runtimeEnv = { ...process.env };
    let backendConfig = null;

    if (runBackend) {
        const javaMajor = checkJava(17);
        const mavenInfo = checkMaven();
        const loaded = loadRuntimeEnv(REPO_ROOT);
        runtimeEnv = loaded.env;
        backendConfig = validateBackendEnv(runtimeEnv);

        console.log(`[tradeflow] Runtime check: Java ${javaMajor}, ${mavenInfo}`);
        console.log(
            loaded.loadedFiles.length > 0
                ? `[tradeflow] Environment loaded from ${loaded.loadedFiles.join(', ')} (shell variables preserved).`
                : '[tradeflow] Using environment variables from current shell.'
        );
        console.log(
            `[tradeflow] Database target: ${backendConfig.dbTarget.display} `
            + `(sslmode=${backendConfig.dbTarget.sslmode}, simulation=${backendConfig.simulationEnabled ? 'enabled' : 'disabled'})`
        );

        await assertPortAvailable(
            backendConfig.port,
            'Spring Boot backend',
            `Stop the process using port ${backendConfig.port} or change PORT in backend/.env.`
        );
        await checkTcpReachable(backendConfig.dbTarget.host, backendConfig.dbTarget.port);
        console.log(`[tradeflow] Database host reachable at ${backendConfig.dbTarget.host}:${backendConfig.dbTarget.port}.`);
    }

    if (runFrontend) {
        assertFrontendDependencies();
        await assertPortAvailable(
            FRONTEND_PORT,
            'Vite frontend',
            `Stop the process using port ${FRONTEND_PORT} before launching the frontend.`
        );
    }

    if (runBackend) {
        await ensureBackendJar();
    }

    const children = [];
    let shuttingDown = false;

    const shutdown = async (exitCode = 0, reason = '') => {
        if (shuttingDown) return;
        shuttingDown = true;
        if (reason) {
            console.log(`\n[tradeflow] ${reason}`);
        }
        await Promise.all(children.map((child) => killProcessTree(child)));
        process.exit(exitCode);
    };

    process.once('SIGINT', () => void shutdown(0, 'Received Ctrl+C (SIGINT). Stopping services cleanly...'));
    process.once('SIGTERM', () => void shutdown(0, 'Received SIGTERM. Stopping services cleanly...'));

    try {
        if (runBackend) {
            console.log(`[tradeflow] Starting Spring Boot backend on http://localhost:${backendConfig.port} ...`);
            const backendExit = { exited: false, reason: '' };
            const backendChild = spawn('java', ['-jar', BACKEND_JAR], {
                cwd: REPO_ROOT,
                env: runtimeEnv,
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            children.push(backendChild);
            attachPrefixedLogs(backendChild, '[backend]');
            backendChild.once('exit', (code, signal) => {
                backendExit.exited = true;
                backendExit.reason = signal ? `signal ${signal}` : `exit code ${code}`;
                if (!shuttingDown) {
                    void shutdown(code && code !== 0 ? code : 1, `Backend stopped (${backendExit.reason}).`);
                }
            });

            await waitForBackendReady(backendChild, backendConfig.port, backendExit);
            console.log('[tradeflow] Backend status: UP | Database connectivity: VERIFIED (/actuator/health UP)');
        }

        if (runFrontend) {
            const backendPort = backendConfig ? backendConfig.port : Number(process.env.PORT || 8080);
            const frontendEnv = {
                ...runtimeEnv,
                VITE_DEV_PROXY_TARGET: runtimeEnv.VITE_DEV_PROXY_TARGET || `http://127.0.0.1:${backendPort}`,
            };
            if (!frontendEnv.VITE_MARKET_SOCKET_URL && backendPort !== 8080) {
                frontendEnv.VITE_MARKET_SOCKET_URL = `ws://127.0.0.1:${backendPort}/api/v1/market/stream`;
            }

            console.log(`[tradeflow] Starting Vite frontend on http://localhost:${FRONTEND_PORT} ...`);
            const frontendExit = { exited: false, reason: '' };
            const frontendChild = spawn(process.execPath, [VITE_BIN], {
                cwd: FRONTEND_DIR,
                env: frontendEnv,
                stdio: ['ignore', 'pipe', 'pipe'],
            });
            children.push(frontendChild);
            attachPrefixedLogs(frontendChild, '[frontend]');
            frontendChild.once('exit', (code, signal) => {
                frontendExit.exited = true;
                frontendExit.reason = signal ? `signal ${signal}` : `exit code ${code}`;
                if (!shuttingDown) {
                    void shutdown(code && code !== 0 ? code : 1, `Frontend stopped (${frontendExit.reason}).`);
                }
            });

            await waitForFrontendReady(frontendChild, FRONTEND_PORT, frontendExit);
            console.log('[tradeflow] Frontend status: READY');
        }

        console.log('\n============================================================');
        console.log(' TradeFlow — Local Environment Ready');
        if (runBackend) {
            console.log(` Database : Connected (${backendConfig.dbTarget.display})`);
            console.log(` Backend  : http://localhost:${backendConfig.port} (Health: UP)`);
        }
        if (runFrontend) {
            console.log(` Frontend : http://localhost:${FRONTEND_PORT}`);
        }
        console.log(' Press Ctrl+C to stop running services gracefully.');
        console.log('============================================================\n');
    } catch (error) {
        console.error(`\n[tradeflow] Startup error: ${error.message}`);
        await Promise.all(children.map((child) => killProcessTree(child)));
        process.exit(1);
    }
}

main().catch((error) => {
    console.error(`[tradeflow] ${error.message}`);
    process.exit(1);
});

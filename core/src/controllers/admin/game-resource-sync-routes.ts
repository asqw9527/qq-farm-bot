import type { Application, Request, Response } from 'express';
import type { AdminContext } from './context';
export {};

const gameResourceSync = require('../../services/game-resource-sync');
const { loadConfigs } = require('../../config/gameConfig');
const { createAuthRequired, requireAdmin, handleApiError } = require('./middleware');

function sendSyncError(res: Response, err: any): void {
    if (Number.isInteger(err?.statusCode)) {
        res.status(err.statusCode).json({
            ok: false,
            error: err?.message || '操作失败',
            code: err?.code,
        });
        return;
    }
    handleApiError(res, err);
}

async function reloadAll(ctx: AdminContext): Promise<{ reloadedWorkers: number; totalWorkers: number }> {
    if (typeof ctx.provider?.reloadAllGameConfigs === 'function') {
        return await ctx.provider.reloadAllGameConfigs();
    }
    loadConfigs();
    return { reloadedWorkers: 0, totalWorkers: 0 };
}

function mountGameResourceSyncRoutes(app: Application, ctx: AdminContext): void {
    const authRequired = createAuthRequired(ctx);

    // 本项目是多用户体系：从 CDN 拉配置、写覆盖层、热重载会改变所有账号的运行时数据，
    // 属于系统级操作，普通用户不得触发。authRequired 必须先解析出 currentUser。
    app.use('/api/system/game-resources', authRequired, requireAdmin);

    app.get('/api/system/game-resources/status', authRequired, async (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: gameResourceSync.getGameResourceSyncStatus() });
        } catch (err: any) {
            sendSyncError(res, err);
        }
    });

    app.post('/api/system/game-resources/scan', authRequired, async (_req: Request, res: Response) => {
        try {
            res.json({ ok: true, data: gameResourceSync.scanLocalGameResourceSources() });
        } catch (err: any) {
            sendSyncError(res, err);
        }
    });

    app.post('/api/system/game-resources/sync', authRequired, async (req: Request, res: Response) => {
        try {
            const { status, done } = gameResourceSync.startGameResourceSync({
                sourceMode: req.body?.sourceMode,
                settingsJson: req.body?.settingsJson,
                forceAllImages: req.body?.forceAllImages === true,
            }, {
                reloadAllGameConfigs: () => reloadAll(ctx),
            });
            done?.catch?.(() => {});
            res.json({ ok: true, data: status });
        } catch (err: any) {
            sendSyncError(res, err);
        }
    });

    app.post('/api/system/game-resources/reset', authRequired, async (_req: Request, res: Response) => {
        try {
            const data = await gameResourceSync.resetGameResourceOverlay({
                reloadAllGameConfigs: () => reloadAll(ctx),
            });
            res.json({ ok: true, data });
        } catch (err: any) {
            sendSyncError(res, err);
        }
    });
}

module.exports = { mountGameResourceSyncRoutes };

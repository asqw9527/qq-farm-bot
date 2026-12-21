import type { Request } from 'express';
import type { ActivityRouteContext } from './types';

export function mountQingMeiActivityRoutes({ app, ctx, withAccount, mountGet }: ActivityRouteContext): void {
    mountGet('/api/activity-center/qingmei', 'getCurrentQingMeiActivity');
    mountGet('/api/activity-center/qingmei/mall-offers', 'getQingMeiMallOffers');
    app.post('/api/activity-center/qingmei/mall/purchase', withAccount((accountId, req: Request) => (
        ctx.provider.purchaseQingMeiMallOffer(accountId, req.body?.kind)
    )));
    app.post('/api/activity-center/qingmei/daily-seed/claim', withAccount(accountId => ctx.provider.claimQingMeiDailySeed(accountId)));
    app.post('/api/activity-center/qingmei/brew/start', withAccount((accountId, req: Request) => ctx.provider.startQingMeiBrew(accountId, req.body?.ingredients ?? req.body?.count)));
    app.post('/api/activity-center/qingmei/brew/continue', withAccount(accountId => ctx.provider.continueQingMeiBrew(accountId)));
    app.post('/api/activity-center/qingmei/brew/settle', withAccount(accountId => ctx.provider.settleQingMeiBrew(accountId)));
}

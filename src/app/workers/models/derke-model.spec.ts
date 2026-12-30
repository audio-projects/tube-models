import { derkEModel } from './derke-model';
import { PentodeModelResult } from './pentode-model-result';

describe('models / derkEModel', () => {

    it('should calculate ip and is correctly when secondary emission is enabled', () => {
        // arrange
        const ep = 100;
        const eg = 50;
        const es = 20;
        const kp = 1.5;
        const mu = 100;
        const kvb = 200;
        const ex = 1.2;
        const kg1 = 0.8;
        const kg2 = 1.0;
        const a = 0.5;
        const alphaS = 0.3;
        const beta = 0.02;
        const secondaryEmission = true;
        const s = 0.1;
        const alphaP = 0.05;
        const lambda = 2.0;
        const v = 0.1;
        const w = 0.2;
        // act
        const result: PentodeModelResult = derkEModel(ep, eg, es, kp, mu, kvb, ex, kg1, kg2, a, alphaS, beta, secondaryEmission, s, alphaP, lambda, v, w);
        // assert
        expect(result.ip).toBeCloseTo(5504734.152209209, 6);
        expect(result.is).toBeCloseTo(89432.2280211086, 6);
    });

    it('should calculate ip and is correctly when secondary emission is disabled', () => {
        // arrange
        const ep = 100;
        const eg = 50;
        const es = 20;
        const kp = 1.5;
        const mu = 100;
        const kvb = 200;
        const ex = 1.2;
        const kg1 = 0.8;
        const kg2 = 1.0;
        const a = 0.5;
        const alphaS = 0.3;
        const beta = 0.02;
        const secondaryEmission = false;
        const s = 0;
        const alphaP = 0;
        const lambda = 0;
        const v = 0;
        const w = 0;
        // act
        const result: PentodeModelResult = derkEModel(ep, eg, es, kp, mu, kvb, ex, kg1, kg2, a, alphaS, beta, secondaryEmission, s, alphaP, lambda, v, w);
        // assert
        expect(result.ip).toBeCloseTo(5504862.902945861, 6);
        expect(result.is).toBeCloseTo(89303.47728445704, 6);
    });
});

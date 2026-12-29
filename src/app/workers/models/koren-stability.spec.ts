import { ipk } from './ipk';
import { normanKorenPentodeModel } from './norman-koren-pentode-model';
import { normanKorenTriodeModel } from './norman-koren-triode-model';
import { normanKorenTriodeModelError } from './norman-koren-triode-model-error';
import { softplus } from './softplus';

describe('Koren model numerical stability', () => {
    it('matches the direct expression at ordinary inputs and retains the negative tail', () => {
        for (const x of [-5, 0, 5, 40, 41]) {
            expect(softplus(x)).toBeCloseTo(Math.log(1 + Math.exp(x)), 12);
        }
        expect(softplus(-40)).toBeGreaterThan(0);
    });

    it('keeps currents finite when the exponent argument is 1000', () => {
        expect(ipk(995, 3, 5, 1, 16, 1)).toBeCloseTo(600, 10);
        expect(normanKorenTriodeModel(3, 995, 5, 1, 16, 1, 1000).ip).toBeCloseTo(600, 10);
        expect(normanKorenPentodeModel(16, 995, 5, 5, 1, 16, 1, 1000, 1000).ip).toBeCloseTo(1000 * Math.PI / 4, 10);
    });

    it('approaches cutoff for a large negative grid voltage', () => {
        expect(ipk(-1005, 3, 5, 1, 16, 1)).toBe(0);
        expect(normanKorenTriodeModel(3, -1005, 5, 1, 16, 1, 1000).ip).toBe(0);
        expect(normanKorenPentodeModel(16, -1005, 5, 5, 1, 16, 1, 1000, 1000).ip).toBe(0);
    });

    it('keeps large plate and screen voltage trials finite', () => {
        for (const voltage of [-10000, 10000]) {
            expect(Number.isFinite(ipk(1, voltage, 1000, 1, 16, 1.5))).toBeTrue();
            expect(Number.isFinite(normanKorenTriodeModel(voltage, 1, 1000, 1, 16, 1.5, 1000).ip)).toBeTrue();
            const pentode = normanKorenPentodeModel(voltage, 1, voltage, 1000, 1, 16, 1.5, 1000, 1000);
            expect(Number.isFinite(pentode.ip)).toBeTrue();
            expect(Number.isFinite(pentode.is)).toBeTrue();
        }
    });

    it('returns the measured residual instead of the invalid-fit penalty', () => {
        const files = [{
            name: 'test', measurementType: 'triode', measurementTypeLabel: 'Triode', egOffset: 0,
            series: [{ points: [{ ep: 3, eg: 995, ip: 599 }] }],
        }];
        const error = normanKorenTriodeModelError(files, 5, 1, 16, 1, 1000);
        expect(error.sse).toBeCloseTo(1, 10);
        expect(error.rmse).toBeCloseTo(1, 10);
    });
});

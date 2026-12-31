import { TestBed } from '@angular/core/testing';
import { Analytics } from '@angular/fire/analytics';
import { appConfig } from './app.config';

describe('app / appConfig', () => {
    it('should not provide firebase analytics in development', () => {
        // arrange
        TestBed.configureTestingModule({
            providers: [...appConfig.providers]
        });
        // act
        const analytics = TestBed.inject(Analytics, null);
        // assert
        expect(analytics).toBeNull();
    });
});

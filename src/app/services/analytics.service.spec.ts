import { fakeAsync, flushMicrotasks, TestBed } from '@angular/core/testing';
import { Analytics } from '@angular/fire/analytics';
import { ANALYTICS_RUNTIME, AnalyticsRuntime, AnalyticsService } from './analytics.service';

describe('services / AnalyticsService', () => {
    const mockAnalytics = jasmine.createSpyObj<Analytics>('Analytics', ['app']);

    it('should not initialize analytics when browser support is missing', fakeAsync(() => {
        // arrange
        spyOn(console, 'error');
        const logEventSpy = jasmine.createSpy('logEvent');
        const setUserIdSpy = jasmine.createSpy('setUserId');
        const setUserPropertiesSpy = jasmine.createSpy('setUserProperties');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.resolve(false),
            logEvent: logEventSpy,
            setUserId: setUserIdSpy,
            setUserProperties: setUserPropertiesSpy
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.callFake(() => {
            throw new Error('Analytics provider should not be resolved');
        });
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.logEvent('tube_view', { tube_id: 'tube123' });
        service.setUserId('user123');
        service.setUserProperties({ userType: 'premium' });
        flushMicrotasks();
        // assert
        expect(analyticsFactory).not.toHaveBeenCalled();
        expect(logEventSpy).not.toHaveBeenCalled();
        expect(setUserIdSpy).not.toHaveBeenCalled();
        expect(setUserPropertiesSpy).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    }));

    it('should handle a rejected support check without throwing', fakeAsync(() => {
        // arrange
        spyOn(console, 'error');
        const logEventSpy = jasmine.createSpy('logEvent');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.reject(new Error('Analytics blocked')),
            logEvent: logEventSpy,
            setUserId: jasmine.createSpy('setUserId'),
            setUserProperties: jasmine.createSpy('setUserProperties')
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.logEvent('tube_view', { tube_id: 'tube123' });
        flushMicrotasks();
        // assert
        expect(analyticsFactory).not.toHaveBeenCalled();
        expect(logEventSpy).not.toHaveBeenCalled();
        expect(console.error).toHaveBeenCalledWith('Error initializing analytics:', jasmine.any(Error));
    }));

    it('should handle a failing analytics provider without affecting the app', fakeAsync(() => {
        // arrange
        spyOn(console, 'error');
        const logEventSpy = jasmine.createSpy('logEvent');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.resolve(true),
            logEvent: logEventSpy,
            setUserId: jasmine.createSpy('setUserId'),
            setUserProperties: jasmine.createSpy('setUserProperties')
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.callFake(() => {
            throw new Error('Analytics provider failed');
        });
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.logEvent('tube_view', { tube_id: 'tube123' });
        flushMicrotasks();
        // assert
        expect(analyticsFactory).toHaveBeenCalledTimes(1);
        expect(logEventSpy).not.toHaveBeenCalled();
        expect(console.error).toHaveBeenCalledWith('Error initializing analytics:', jasmine.any(Error));
    }));

    it('should log to the console without initializing analytics in development', fakeAsync(() => {
        // arrange
        spyOn(console, 'log');
        const isSupportedSpy = jasmine.createSpy('isSupported').and.returnValue(Promise.resolve(true));
        const logEventSpy = jasmine.createSpy('logEvent');
        const setUserIdSpy = jasmine.createSpy('setUserId');
        const setUserPropertiesSpy = jasmine.createSpy('setUserProperties');
        const runtime: AnalyticsRuntime = {
            production: false,
            isSupported: isSupportedSpy,
            logEvent: logEventSpy,
            setUserId: setUserIdSpy,
            setUserProperties: setUserPropertiesSpy
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.logEvent('test_event', { test_param: 'value' });
        service.setUserId('user123');
        service.setUserId(null);
        service.setUserProperties({ userType: 'premium' });
        flushMicrotasks();
        // assert
        expect(console.log).toHaveBeenCalledWith('[Analytics - Dev Mode]', 'test_event', { test_param: 'value' });
        expect(console.log).toHaveBeenCalledWith('[Analytics - Dev Mode] setUserId:', 'user123');
        expect(console.log).toHaveBeenCalledWith('[Analytics - Dev Mode] setUserId:', null);
        expect(console.log).toHaveBeenCalledWith('[Analytics - Dev Mode] setUserProperties:', { userType: 'premium' });
        expect(isSupportedSpy).not.toHaveBeenCalled();
        expect(analyticsFactory).not.toHaveBeenCalled();
        expect(logEventSpy).not.toHaveBeenCalled();
        expect(setUserIdSpy).not.toHaveBeenCalled();
        expect(setUserPropertiesSpy).not.toHaveBeenCalled();
    }));

    it('should lazily resolve analytics and log every event in production', fakeAsync(() => {
        // arrange
        const logEventSpy = jasmine.createSpy('logEvent');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.resolve(true),
            logEvent: logEventSpy,
            setUserId: jasmine.createSpy('setUserId'),
            setUserProperties: jasmine.createSpy('setUserProperties')
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        expect(analyticsFactory).not.toHaveBeenCalled();
        flushMicrotasks();
        expect(analyticsFactory).toHaveBeenCalledTimes(1);
        service.logEvent('custom_event', { test_param: 'value' });
        service.logTubeView('tube123');
        service.logTubeUpload('.utd', 'triode');
        service.logParameterCalculation('norman-koren-triode', 'triode');
        service.logPlotGeneration('characteristic_curve', 'pentode');
        service.logTubeSave('tube123', true);
        service.logTubeShare('tube123');
        service.logTubeSearch(5);
        service.logOptimization('powell', true, 100);
        service.logLogin('google');
        service.logSignUp('google');
        flushMicrotasks();
        // assert
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'custom_event', { test_param: 'value' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'tube_view', { tube_id: 'tube123' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'tube_upload', { file_type: '.utd', tube_type: 'triode' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'parameter_calculation', { model_type: 'norman-koren-triode', tube_type: 'triode' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'plot_generation', { plot_type: 'characteristic_curve', tube_type: 'pentode' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'tube_save', { tube_id: 'tube123', is_update: true });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'tube_share', { tube_id: 'tube123' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'tube_search', { results_count: 5 });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'optimization_complete', { algorithm_type: 'powell', convergence: true, iterations: 100 });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'login', { method: 'google' });
        expect(logEventSpy).toHaveBeenCalledWith(mockAnalytics, 'sign_up', { method: 'google' });
    }));

    it('should queue production calls until initialization completes and preserve order', fakeAsync(() => {
        // arrange
        let resolveSupport: (supported: boolean) => void = () => undefined;
        const isSupportedSpy = jasmine.createSpy('isSupported').and.returnValue(new Promise<boolean>((resolve) => {
            resolveSupport = resolve;
        }));
        const logEventSpy = jasmine.createSpy('logEvent');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: isSupportedSpy,
            logEvent: logEventSpy,
            setUserId: jasmine.createSpy('setUserId'),
            setUserProperties: jasmine.createSpy('setUserProperties')
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        service.logEvent('first_event');
        service.logEvent('second_event');
        flushMicrotasks();
        expect(analyticsFactory).not.toHaveBeenCalled();
        expect(logEventSpy).not.toHaveBeenCalled();
        resolveSupport(true);
        flushMicrotasks();
        // assert
        expect(analyticsFactory).toHaveBeenCalledTimes(1);
        expect(logEventSpy.calls.count()).toBe(2);
        expect(logEventSpy.calls.argsFor(0)[0]).toBe(mockAnalytics);
        expect(logEventSpy.calls.argsFor(0)[1]).toBe('first_event');
        expect(logEventSpy.calls.argsFor(1)[0]).toBe(mockAnalytics);
        expect(logEventSpy.calls.argsFor(1)[1]).toBe('second_event');
    }));

    it('should drop queued calls when support becomes unavailable', fakeAsync(() => {
        // arrange
        spyOn(console, 'error');
        let resolveSupport: (supported: boolean) => void = () => undefined;
        const isSupportedSpy = jasmine.createSpy('isSupported').and.returnValue(new Promise<boolean>((resolve) => {
            resolveSupport = resolve;
        }));
        const logEventSpy = jasmine.createSpy('logEvent');
        const setUserIdSpy = jasmine.createSpy('setUserId');
        const setUserPropertiesSpy = jasmine.createSpy('setUserProperties');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: isSupportedSpy,
            logEvent: logEventSpy,
            setUserId: setUserIdSpy,
            setUserProperties: setUserPropertiesSpy
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        service.logEvent('queued_event');
        service.setUserId('user123');
        service.setUserProperties({ userType: 'premium' });
        flushMicrotasks();
        resolveSupport(false);
        flushMicrotasks();
        // assert
        expect(analyticsFactory).not.toHaveBeenCalled();
        expect(logEventSpy).not.toHaveBeenCalled();
        expect(setUserIdSpy).not.toHaveBeenCalled();
        expect(setUserPropertiesSpy).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    }));

    it('should ignore analytics calls when the provider resolves to null', fakeAsync(() => {
        // arrange
        spyOn(console, 'error');
        const logEventSpy = jasmine.createSpy('logEvent');
        const setUserIdSpy = jasmine.createSpy('setUserId');
        const setUserPropertiesSpy = jasmine.createSpy('setUserProperties');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.resolve(true),
            logEvent: logEventSpy,
            setUserId: setUserIdSpy,
            setUserProperties: setUserPropertiesSpy
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(null);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.logEvent('test_event');
        service.setUserId('user123');
        service.setUserProperties({ userType: 'premium' });
        flushMicrotasks();
        // assert
        expect(analyticsFactory).toHaveBeenCalledTimes(1);
        expect(logEventSpy).not.toHaveBeenCalled();
        expect(setUserIdSpy).not.toHaveBeenCalled();
        expect(setUserPropertiesSpy).not.toHaveBeenCalled();
        expect(console.error).not.toHaveBeenCalled();
    }));

    it('should set and clear the user id and user properties in production', fakeAsync(() => {
        // arrange
        const setUserIdSpy = jasmine.createSpy('setUserId');
        const setUserPropertiesSpy = jasmine.createSpy('setUserProperties');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.resolve(true),
            logEvent: jasmine.createSpy('logEvent'),
            setUserId: setUserIdSpy,
            setUserProperties: setUserPropertiesSpy
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.setUserId('user123');
        service.setUserId(null);
        service.setUserProperties({ userType: 'premium' });
        flushMicrotasks();
        // assert
        expect(setUserIdSpy.calls.count()).toBe(2);
        expect(setUserIdSpy.calls.argsFor(0)).toEqual([mockAnalytics, 'user123']);
        expect(setUserIdSpy.calls.argsFor(1)).toEqual([mockAnalytics, null]);
        expect(setUserPropertiesSpy).toHaveBeenCalledWith(mockAnalytics, { userType: 'premium' });
    }));

    it('should catch analytics sdk errors in production', fakeAsync(() => {
        // arrange
        spyOn(console, 'error');
        const runtime: AnalyticsRuntime = {
            production: true,
            isSupported: () => Promise.resolve(true),
            logEvent: jasmine.createSpy('logEvent').and.throwError('Event failed'),
            setUserId: jasmine.createSpy('setUserId').and.throwError('User id failed'),
            setUserProperties: jasmine.createSpy('setUserProperties').and.throwError('Properties failed')
        };
        const analyticsFactory = jasmine.createSpy('analyticsFactory').and.returnValue(mockAnalytics);
        TestBed.configureTestingModule({
            providers: [
                AnalyticsService,
                { provide: ANALYTICS_RUNTIME, useValue: runtime },
                { provide: Analytics, useFactory: analyticsFactory }
            ]
        });
        // act
        const service = TestBed.inject(AnalyticsService);
        flushMicrotasks();
        service.logEvent('test_event');
        service.setUserId('user123');
        service.setUserProperties({ userType: 'premium' });
        flushMicrotasks();
        // assert
        expect(console.error).toHaveBeenCalledTimes(3);
        expect(console.error).toHaveBeenCalledWith('Error logging analytics data:', jasmine.any(Error));
    }));
});

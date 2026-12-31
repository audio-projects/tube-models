import { Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { Analytics, isSupported, logEvent, setUserId, setUserProperties } from '@angular/fire/analytics';
import { environment } from '../../environments/environment';

// expose analytics configuration and sdk calls through a replaceable token
export interface AnalyticsRuntime {
    production: boolean;
    isSupported(): Promise<boolean>;
    logEvent(analytics: Analytics, eventName: string, eventParams?: Record<string, unknown>): void;
    setUserId(analytics: Analytics, userId: string | null): void;
    setUserProperties(analytics: Analytics, properties: Record<string, unknown>): void;
}

// create the default runtime bound to the environment and firebase sdk
export const ANALYTICS_RUNTIME = new InjectionToken<AnalyticsRuntime>('analytics runtime', {
    providedIn: 'root',
    factory: (): AnalyticsRuntime => ({
        production: environment.production,
        isSupported: () => isSupported(),
        logEvent: (analytics, eventName, eventParams) => logEvent(analytics, eventName, eventParams),
        setUserId: (analytics, userId) => setUserId(analytics, userId),
        setUserProperties: (analytics, properties) => setUserProperties(analytics, properties)
    })
});

// log analytics events only in production and only when analytics is available
@Injectable({
    providedIn: 'root'
})
export class AnalyticsService {
    private readonly injector = inject(Injector);
    private readonly runtime = inject(ANALYTICS_RUNTIME);
    private analytics: Analytics | null = null;
    private readonly initialization: Promise<void>;

    constructor() {
        // start resolving the optional analytics instance without blocking startup
        this.initialization = this.initialize();
    }

    // resolve analytics support before requesting the lazy provider instance
    private async initialize(): Promise<void> {
        // leave analytics disabled outside production
        if (!this.runtime.production) {
            return;
        }
        try {
            // check browser support before touching the firebase provider
            const supported = await this.runtime.isSupported();
            // skip provider resolution when analytics is unsupported or blocked
            if (!supported) {
                return;
            }
            // resolve the analytics token only after the support check succeeds
            this.analytics = this.injector.get(Analytics, null);
        }
        catch (error) {
            // keep analytics failures from breaking application startup
            console.error('Error initializing analytics:', error);
        }
    }

    // run a production analytics action once initialization settles
    private runWhenReady(action: (analytics: Analytics) => void): void {
        // ignore calls outside production
        if (!this.runtime.production) {
            return;
        }
        // queue the action until the support check and provider resolution finish
        void this.initialization.then(() => {
            // skip the action when analytics is disabled or unavailable
            const analytics = this.analytics;
            if (!analytics) {
                return;
            }
            try {
                // send the queued action to the firebase analytics instance
                action(analytics);
            }
            catch (error) {
                // keep analytics errors from affecting user actions
                console.error('Error logging analytics data:', error);
            }
        });
    }

    // log a custom event to firebase analytics
    logEvent(eventName: string, eventParams?: Record<string, unknown>): void {
        // log events to the console in development mode
        if (!this.runtime.production) {
            console.log('[Analytics - Dev Mode]', eventName, eventParams);
            return;
        }
        // dispatch the event after production analytics initializes
        this.runWhenReady((analytics) => {
            this.runtime.logEvent(analytics, eventName, eventParams);
        });
    }

    // log when a user views a tube
    logTubeView(tubeId: string): void {
        // send only the public tube document id
        this.logEvent('tube_view', {
            tube_id: tubeId
        });
    }

    // log when a user uploads tube data
    logTubeUpload(fileType: string, tubeType?: string): void {
        // record the uploaded file type and optional tube type
        this.logEvent('tube_upload', {
            file_type: fileType,
            tube_type: tubeType
        });
    }

    // log when spice parameters are calculated
    logParameterCalculation(modelType: string, tubeType: string): void {
        // record the model and tube types
        this.logEvent('parameter_calculation', {
            model_type: modelType,
            tube_type: tubeType
        });
    }

    // log when a plot is generated
    logPlotGeneration(plotType: string, tubeType: string): void {
        // record the plot and tube types
        this.logEvent('plot_generation', {
            plot_type: plotType,
            tube_type: tubeType
        });
    }

    // log when a tube is saved to firebase
    logTubeSave(tubeId: string, isUpdate: boolean): void {
        // record the tube id and whether this is an update
        this.logEvent('tube_save', {
            tube_id: tubeId,
            is_update: isUpdate
        });
    }

    // log when a user shares a tube
    logTubeShare(tubeId: string): void {
        // record the public tube document id
        this.logEvent('tube_share', {
            tube_id: tubeId
        });
    }

    // log search activity without recording the free-text query
    logTubeSearch(resultsCount: number): void {
        // send only the result count
        this.logEvent('tube_search', {
            results_count: resultsCount
        });
    }

    // log when an optimization algorithm completes
    logOptimization(algorithmType: string, convergence: boolean, iterations?: number): void {
        // record the algorithm, convergence state and iteration count
        this.logEvent('optimization_complete', {
            algorithm_type: algorithmType,
            convergence: convergence,
            iterations: iterations
        });
    }

    // log a user login event
    logLogin(method: string): void {
        // record the authentication method
        this.logEvent('login', {
            method: method
        });
    }

    // log a user sign up event
    logSignUp(method: string): void {
        // record the authentication method
        this.logEvent('sign_up', {
            method: method
        });
    }

    // set or clear the analytics user id
    setUserId(userId: string | null): void {
        // log user id changes to the console in development mode
        if (!this.runtime.production) {
            console.log('[Analytics - Dev Mode] setUserId:', userId);
            return;
        }
        // apply the user id after production analytics initializes
        this.runWhenReady((analytics) => {
            this.runtime.setUserId(analytics, userId);
        });
    }

    // set user properties for analytics segmentation
    setUserProperties(properties: Record<string, unknown>): void {
        // log user properties to the console in development mode
        if (!this.runtime.production) {
            console.log('[Analytics - Dev Mode] setUserProperties:', properties);
            return;
        }
        // apply the user properties after production analytics initializes
        this.runWhenReady((analytics) => {
            this.runtime.setUserProperties(analytics, properties);
        });
    }
}

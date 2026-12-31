import { inject, Injectable } from '@angular/core';
import { SettingsService } from './settings.service';

// provide app-wide debug logging gated by persisted settings
@Injectable({
    providedIn: 'root'
})
export class LoggerService {

    private readonly settingsService = inject(SettingsService);
    private _debugEnabled: boolean = this.settingsService.get<boolean>('logging.debug') ?? false;

    // read the persisted debug logging state
    get debugEnabled(): boolean {
        return this._debugEnabled;
    }

    // update and persist the debug logging state
    set debugEnabled(value: boolean) {
        this._debugEnabled = value;
        this.settingsService.set('logging.debug', value);
    }

    // write a debug message only when debug logging is enabled
    debug(message: string, ...args: unknown[]): void {
        // write output only when the persisted flag is enabled
        if (this._debugEnabled) {
            // forward the message and extra arguments to the console
            console.log(message, ...args);
        }
    }
}

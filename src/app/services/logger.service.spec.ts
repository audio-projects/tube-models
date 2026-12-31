import { TestBed } from '@angular/core/testing';
import { LoggerService } from './logger.service';
import { SettingsService } from './settings.service';

describe('LoggerService', () => {

    it('should not log when debug logging is disabled', () => {
        // arrange
        const settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.returnValue(null);
        TestBed.configureTestingModule({
            providers: [
                LoggerService,
                { provide: SettingsService, useValue: settingsService }
            ]
        });
        const service = TestBed.inject(LoggerService);
        const logSpy = spyOn(console, 'log');
        // act
        service.debug('debug message', { id: 1 });
        // assert
        expect(service.debugEnabled).toBeFalse();
        expect(logSpy).not.toHaveBeenCalled();
    });

    it('should log message and arguments when debug logging is enabled', () => {
        // arrange
        const settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.callFake(((key: string) => key === 'logging.debug' ? true : null) as SettingsService['get']);
        TestBed.configureTestingModule({
            providers: [
                LoggerService,
                { provide: SettingsService, useValue: settingsService }
            ]
        });
        const service = TestBed.inject(LoggerService);
        const logSpy = spyOn(console, 'log');
        // act
        service.debug('debug message', { id: 1 });
        // assert
        expect(service.debugEnabled).toBeTrue();
        expect(settingsService.get).toHaveBeenCalledWith('logging.debug');
        expect(logSpy).toHaveBeenCalledWith('debug message', { id: 1 });
    });

    it('should persist the debug logging flag when changed', () => {
        // arrange
        const settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.returnValue(null);
        TestBed.configureTestingModule({
            providers: [
                LoggerService,
                { provide: SettingsService, useValue: settingsService }
            ]
        });
        const service = TestBed.inject(LoggerService);
        const logSpy = spyOn(console, 'log');
        // act
        service.debugEnabled = true;
        service.debug('enabled message');
        // assert
        expect(settingsService.set).toHaveBeenCalledWith('logging.debug', true);
        expect(service.debugEnabled).toBeTrue();
        expect(logSpy).toHaveBeenCalledWith('enabled message');
    });
});

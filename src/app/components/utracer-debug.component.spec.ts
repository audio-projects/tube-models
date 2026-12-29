import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdcData } from '../services/utracer.service';
import { SettingsService } from '../services/settings.service';
import { UTracerDebugComponent } from './utracer-debug.component';

describe('UTracerDebugComponent', () => {

    let baseAdcData: AdcData;
    let component: UTracerDebugComponent;
    let fixture: ComponentFixture<UTracerDebugComponent>;

    beforeEach(() => {
        baseAdcData = {
            status: 0,
            plateCurrentBytes: [0, 1],
            plateCurrentValue: 1,
            plateCurrent: 1.5,
            plateCurrentRawBytes: [0, 2],
            plateCurrentRawValue: 2,
            plateCurrentRaw: 2.5,
            screenCurrentBytes: [0, 0],
            screenCurrentValue: 0,
            screenCurrent: 0,
            screenCurrentRawBytes: [0, 0],
            screenCurrentRawValue: 0,
            screenCurrentRaw: 0,
            plateVoltageBytes: [0, 3],
            plateVoltageValue: 3,
            plateVoltage: 100.5,
            screenVoltageBytes: [0, 0],
            screenVoltageValue: 0,
            screenVoltage: 0,
            positivePowerSupplyVoltageBytes: [0, 4],
            positivePowerSupplyVoltageValue: 4,
            positivePowerSupplyVoltage: 20.5,
            negativePowerSupplyVoltageBytes: [0, 5],
            negativePowerSupplyVoltageValue: 5,
            negativePowerSupplyVoltage: -40.5,
            plateCurrentGainValue: 1,
            plateCurrentGain: 2,
            screenCurrentGainValue: 1,
            screenCurrentGain: 2,
            plateCurrentAverage: 1,
            screenCurrentAverage: 1
        };
        const settingsService = jasmine.createSpyObj<SettingsService>('SettingsService', ['get', 'set']);
        settingsService.get.and.returnValue(null);
        settingsService.set.and.stub();
        TestBed.configureTestingModule({
            imports: [UTracerDebugComponent],
            providers: [
                { provide: SettingsService, useValue: settingsService }
            ]
        });
        fixture = TestBed.createComponent(UTracerDebugComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('creates', () => {
        // assert
        expect(component).toBeTruthy();
    });

    it('renders no table when no ADC data and alwaysShow is false', () => {
        // assert
        expect(fixture.nativeElement.querySelector('table')).toBeNull();
    });

    it('renders table when alwaysShow is true', () => {
        // arrange
        fixture.componentRef.setInput('alwaysShow', true);
        // act
        fixture.detectChanges();
        // assert
        expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
    });

    it('renders HEX and DEC rows when detail data is shown', () => {
        // arrange
        fixture.componentRef.setInput('adcData', baseAdcData);
        fixture.componentRef.setInput('details', true);
        fixture.componentRef.setInput('alwaysShow', true);
        // act
        fixture.detectChanges();
        // assert
        const text = fixture.nativeElement.textContent as string;
        expect(text).toContain('HEX');
        expect(text).toContain('DEC');
        expect(text).toContain('0001');
        expect(text).toContain('0002');
        expect(text).toContain('Plate Current Gain: 2');
    });
});

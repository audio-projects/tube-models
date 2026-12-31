import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TubeComponent } from './tube.component';
import { ActivatedRoute, Router } from '@angular/router';
import { DerkEPentodeModelParametersComponent } from './derke-pentode-model-parameters.component';
import { DerkPentodeModelParametersComponent } from './derk-pentode-model-parameters.component';
import { FirebaseTubeService } from '../services/firebase-tube.service';
import { AuthService } from '../services/auth.service';
import { AnalyticsService } from '../services/analytics.service';
import { ModelService } from '../services/model.service';
import { LoggerService } from '../services/logger.service';
import { ToastService } from '../services/toast.service';
import { UTracerService } from '../services/utracer.service';
import { SerialPort } from '../services/serial.types';
import { TubeInformation } from './tube-information';
import { File as TubeFile } from '../files';
import { of, throwError } from 'rxjs';
import { User } from '@angular/fire/auth';

describe('TubeComponent', () => {
    let component: TubeComponent;
    let fixture: ComponentFixture<TubeComponent>;
    let firebaseTubeService: jasmine.SpyObj<FirebaseTubeService>;
    let authService: jasmine.SpyObj<AuthService>;
    let analyticsService: jasmine.SpyObj<AnalyticsService>;
    let modelService: jasmine.SpyObj<ModelService>;
    let loggerService: jasmine.SpyObj<LoggerService>;
    let toastService: jasmine.SpyObj<ToastService>;
    let router: jasmine.SpyObj<Router>;
    let route: ActivatedRoute;

    const mockUser: User = {
        uid: 'user123',
        email: 'test@example.com',
        displayName: 'Test User'
    } as User;

    const mockTube: TubeInformation = {
        id: 'tube1',
        name: 'ECC83',
        manufacturer: 'Mullard',
        type: 'Triode',
        comments: 'Test triode',
        lastUpdatedOn: '2023-10-01',
        files: [],
        owner: 'user123'
    };

    const mockTubeFile: TubeFile = {
        name: 'test.utd',
        measurementType: 'IP_VA_VG_VH',
        measurementTypeLabel: 'Plate Current vs Plate/Grid Voltage',
        egOffset: 0,
        series: [
            {
                eg: -1,
                points: [
                    { index: 1, ip: 0.5, eg: -1, ep: 100, es: 0, is: 0, eh: 6.3 },
                    { index: 2, ip: 1.0, eg: -1, ep: 150, es: 0, is: 0, eh: 6.3 }
                ]
            }
        ]
    };

    beforeEach(async () => {
        const firebaseTubeServiceSpy = jasmine.createSpyObj('FirebaseTubeService', [
            'getTubeById',
            'saveTube',
            'updateTube',
            'deleteTube',
            'isOwner'
        ]);
        const authServiceSpy = jasmine.createSpyObj('AuthService', [
            'isAuthenticated',
            'getCurrentUser'
        ], {
            user$: of(null)
        });
        const analyticsServiceSpy = jasmine.createSpyObj('AnalyticsService', [
            'logTubeView',
            'logTubeSave',
            'logTubeUpload',
            'logPlotGeneration',
            'logParameterCalculation'
        ]);
        const modelServiceSpy = jasmine.createSpyObj('ModelService', [
            'getTriodeModel',
            'getTriodeModelDefinition',
            'getPentodeModel',
            'getPentodeModelDefinition',
            'getDerkModel',
            'getDerkModelDefinition',
            'getDerkEModel',
            'getDerkEModelDefinition'
        ]);
        const loggerServiceSpy = jasmine.createSpyObj('LoggerService', ['debug']);
        const toastServiceSpy = jasmine.createSpyObj('ToastService', [
            'success',
            'error',
            'warning',
            'info',
            'confirm'
        ]);
        const routerSpy = jasmine.createSpyObj('Router', ['navigate']);

        const mockActivatedRoute = {
            snapshot: {
                paramMap: {
                    get: jasmine.createSpy('get').and.returnValue('tube1')
                }
            }
        };

        await TestBed.configureTestingModule({
            imports: [TubeComponent],
            providers: [
                { provide: FirebaseTubeService, useValue: firebaseTubeServiceSpy },
                { provide: AuthService, useValue: authServiceSpy },
                { provide: AnalyticsService, useValue: analyticsServiceSpy },
                { provide: ModelService, useValue: modelServiceSpy },
                { provide: LoggerService, useValue: loggerServiceSpy },
                { provide: ToastService, useValue: toastServiceSpy },
                { provide: Router, useValue: routerSpy },
                { provide: ActivatedRoute, useValue: mockActivatedRoute }
            ]
        }).compileComponents();

        firebaseTubeService = TestBed.inject(FirebaseTubeService) as jasmine.SpyObj<FirebaseTubeService>;
        authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
        analyticsService = TestBed.inject(AnalyticsService) as jasmine.SpyObj<AnalyticsService>;
        modelService = TestBed.inject(ModelService) as jasmine.SpyObj<ModelService>;
        loggerService = TestBed.inject(LoggerService) as jasmine.SpyObj<LoggerService>;
        toastService = TestBed.inject(ToastService) as jasmine.SpyObj<ToastService>;
        router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
        route = TestBed.inject(ActivatedRoute);
        fixture = TestBed.createComponent(TubeComponent);
        component = fixture.componentInstance;
    });

    it('should create', () => {
        // assert
        expect(component).toBeTruthy();
    });

    describe('OnPush state updates', () => {
        it('should update rendered model parameters when the triode worker succeeds', () => {
            // arrange
            const loadedTube: TubeInformation = { ...mockTube, files: [mockTubeFile] };
            firebaseTubeService.getTubeById.and.returnValue(of(loadedTube));
            modelService.getTriodeModel.and.returnValue({ name: 'ECC83_TRIODE', model: '.subckt ECC83_TRIODE P G K\n.ends' });
            modelService.getTriodeModelDefinition.and.returnValue('.param KP=600 MU=100');
            fixture.detectChanges();
            const originalTube = component.tube;
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);

            // act
            component.calculateTriodeModelParameters();
            worker.onmessage?.({ data: { type: 'succeeded', parameters: { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, rmse: 0.5 } } } as MessageEvent);
            fixture.detectChanges();

            // assert
            expect(component.tube).not.toBe(originalTube);
            expect(originalTube?.triodeModelParameters).toBeUndefined();
            expect(component.isCalculatingTriodeParameters).toBeFalse();
            expect(worker.terminate).toHaveBeenCalled();
            expect(fixture.nativeElement.textContent).toContain('SPICE model parameters calculated');
            expect(fixture.nativeElement.textContent).toContain('.subckt ECC83_TRIODE');
        });

        it('should adopt updated tube when model parameters reset in a child component', () => {
            // arrange
            const originalTube: TubeInformation = {
                ...mockTube,
                files: [mockTubeFile],
                triodeModelParameters: { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, calculatedOn: '2023-10-01T12:00:00Z', rmse: 0.5 }
            };
            firebaseTubeService.getTubeById.and.returnValue(of(originalTube));
            modelService.getTriodeModel.and.returnValue({ name: 'ECC83_TRIODE', model: '.subckt ECC83_TRIODE P G K\n.ends' });
            modelService.getTriodeModelDefinition.and.returnValue('.param KP=600 MU=100');
            fixture.detectChanges();
            const resetButton = fixture.nativeElement.querySelector('.triode-model-parameters button[title="Reset SPICE Parameters"]') as HTMLButtonElement;

            // act
            resetButton.click();
            fixture.detectChanges();

            // assert
            expect(component.tube).not.toBe(originalTube);
            expect(component.tube?.triodeModelParameters).toBeUndefined();
            expect(originalTube.triodeModelParameters).toBeDefined();
            expect(fixture.nativeElement.querySelector('.triode-model-parameters').textContent).toContain('SPICE model parameters have not been calculated yet');
        });

        it('should update rendered pentode model parameters when the pentode worker succeeds', () => {
            // arrange
            const loadedTube: TubeInformation = { ...mockTube, type: 'Pentode', files: [mockTubeFile] };
            firebaseTubeService.getTubeById.and.returnValue(of(loadedTube));
            modelService.getPentodeModel.and.returnValue({ name: 'EL84_PENTODE', model: '.subckt EL84_PENTODE P G2 G1 K\n.ends' });
            modelService.getPentodeModelDefinition.and.returnValue('.param KP=500 MU=70');
            fixture.detectChanges();
            const originalTube = component.tube;
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);

            // act
            component.calculatePentodeModelParameters();
            worker.onmessage?.({ data: { type: 'succeeded', parameters: { mu: 70, ex: 1.5, kg1: 800, kg2: 400, kp: 500, kvb: 250, rmse: 0.6 } } } as MessageEvent);
            fixture.detectChanges();

            // assert
            expect(component.tube).not.toBe(originalTube);
            expect(component.tube?.pentodeModelParameters?.mu).toBe(70);
            expect(originalTube?.pentodeModelParameters).toBeUndefined();
            expect(worker.terminate).toHaveBeenCalled();
            expect(fixture.nativeElement.textContent).toContain('SPICE model parameters calculated');
            expect(fixture.nativeElement.textContent).toContain('.subckt EL84_PENTODE');
        });

        it('should adopt Derk secondary emission changes from the child card', () => {
            // arrange
            const loadedTube: TubeInformation = { ...mockTube, type: 'Pentode', files: [mockTubeFile] };
            firebaseTubeService.getTubeById.and.returnValue(of(loadedTube));
            fixture.detectChanges();
            const derkCard = fixture.debugElement.query(By.directive(DerkPentodeModelParametersComponent));
            const checkbox = derkCard.nativeElement.querySelector('#secondaryEmissionCheck') as HTMLInputElement;
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);

            // act
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event('change'));
            fixture.detectChanges();
            component.calculateDerkModelParameters();

            // assert
            expect(component.tube).not.toBe(loadedTube);
            expect(component.tube?.derkModelParameters?.secondaryEmission).toBeTrue();
            expect(worker.postMessage).toHaveBeenCalledWith(jasmine.objectContaining({ secondaryEmission: true }));
        });

        it('should adopt Derk E secondary emission changes from the child card', () => {
            // arrange
            const loadedTube: TubeInformation = { ...mockTube, type: 'Pentode', files: [mockTubeFile] };
            firebaseTubeService.getTubeById.and.returnValue(of(loadedTube));
            fixture.detectChanges();
            const derkECard = fixture.debugElement.query(By.directive(DerkEPentodeModelParametersComponent));
            const checkbox = derkECard.nativeElement.querySelector('#secondaryEmissionCheck') as HTMLInputElement;
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);

            // act
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event('change'));
            fixture.detectChanges();
            component.calculateDerkEModelParameters();

            // assert
            expect(component.tube).not.toBe(loadedTube);
            expect(component.tube?.derkEModelParameters?.secondaryEmission).toBeTrue();
            expect(worker.postMessage).toHaveBeenCalledWith(jasmine.objectContaining({ secondaryEmission: true }));
        });
    });

    describe('serial connection state', () => {
        it('tracks serial connection state and closes the uTracer dialog on disconnect', async () => {
            // arrange
            const uTracerService = TestBed.inject(UTracerService);
            const port: SerialPort = {
                readable: {} as ReadableStream<Uint8Array>,
                writable: {} as WritableStream<Uint8Array>,
                open: jasmine.createSpy('open').and.resolveTo(),
                close: jasmine.createSpy('close').and.resolveTo()
            };
            const serial = new EventTarget() as EventTarget & { requestPort: jasmine.Spy };
            serial.requestPort = jasmine.createSpy('requestPort').and.resolveTo(port);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            // act
            await uTracerService.connect();
            component.showUTracerModal = true;
            // assert
            expect(component.isSerialConnected).toBeTrue();
            // act
            const event = new Event('disconnect') as Event & { port?: SerialPort };
            Object.defineProperty(event, 'port', { value: port });
            serial.dispatchEvent(event);
            // assert
            expect(component.isSerialConnected).toBeFalse();
            expect(component.showUTracerModal).toBeFalse();
            delete (navigator as unknown as Record<string, unknown>)['serial'];
        });

        it('reconnects and reopens the uTracer dialog after disconnect', async () => {
            // arrange
            const uTracerService = TestBed.inject(UTracerService);
            const firstPort: SerialPort = {
                readable: {} as ReadableStream<Uint8Array>,
                writable: {} as WritableStream<Uint8Array>,
                open: jasmine.createSpy('open').and.resolveTo(),
                close: jasmine.createSpy('close').and.resolveTo()
            };
            const secondPort: SerialPort = {
                readable: {} as ReadableStream<Uint8Array>,
                writable: {} as WritableStream<Uint8Array>,
                open: jasmine.createSpy('open').and.resolveTo(),
                close: jasmine.createSpy('close').and.resolveTo()
            };
            const serial = new EventTarget() as EventTarget & { requestPort: jasmine.Spy };
            serial.requestPort = jasmine.createSpy('requestPort').and.resolveTo(firstPort);
            Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
            component.tube = mockTube;
            await uTracerService.connect();
            const event = new Event('disconnect') as Event & { port?: SerialPort };
            Object.defineProperty(event, 'port', { value: firstPort });
            serial.dispatchEvent(event);
            serial.requestPort.and.resolveTo(secondPort);
            // act
            await component.importFromSerial();
            // assert
            expect(serial.requestPort).toHaveBeenCalledTimes(2);
            expect(component.isSerialConnected).toBeTrue();
            expect(component.showUTracerModal).toBeTrue();
            expect(component.serialImportProgress).toBe('');
            expect(toastService.success).toHaveBeenCalledWith('Connected to uTracer');
            delete (navigator as unknown as Record<string, unknown>)['serial'];
        });
    });

    describe('worker logging', () => {
        it('should route triode worker log messages through the logger', () => {
            // arrange
            component.tube = { ...mockTube, files: [mockTubeFile] };
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);
            component.calculateTriodeModelParameters();
            // act
            worker.onmessage?.({ data: { type: 'log', text: 'Optimizing triode' } } as MessageEvent);
            // assert
            expect(loggerService.debug).toHaveBeenCalledWith('log: Optimizing triode');
        });

        it('should route pentode worker log messages through the logger', () => {
            // arrange
            component.tube = { ...mockTube, type: 'Pentode', files: [mockTubeFile] };
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);
            component.calculatePentodeModelParameters();
            // act
            worker.onmessage?.({ data: { type: 'log', text: 'Optimizing pentode' } } as MessageEvent);
            // assert
            expect(loggerService.debug).toHaveBeenCalledWith('log: Optimizing pentode');
        });

        it('should route Derk worker log messages through the logger', () => {
            // arrange
            component.tube = { ...mockTube, type: 'Pentode', files: [mockTubeFile] };
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);
            component.calculateDerkModelParameters();
            // act
            worker.onmessage?.({ data: { type: 'log', text: 'Optimizing Derk' } } as MessageEvent);
            // assert
            expect(loggerService.debug).toHaveBeenCalledWith('log: Optimizing Derk');
        });

        it('should route Derk E worker notification messages through the logger', () => {
            // arrange
            component.tube = { ...mockTube, type: 'Pentode', files: [mockTubeFile] };
            const worker = {
                postMessage: jasmine.createSpy('postMessage'),
                terminate: jasmine.createSpy('terminate'),
                onmessage: null as ((event: MessageEvent) => void) | null,
                onerror: null as ((event: ErrorEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(worker as unknown as Worker);
            component.calculateDerkEModelParameters();
            // act
            worker.onmessage?.({ data: { type: 'notification', text: 'Optimizing Derk E' } } as MessageEvent);
            // assert
            expect(loggerService.debug).toHaveBeenCalledWith('notification: Optimizing Derk E');
        });
    });

    describe('ngOnInit', () => {
        it('should load existing tube when tubeId is provided', () => {
            // arrange
            firebaseTubeService.getTubeById.and.returnValue(of(mockTube));

            // act
            component.ngOnInit();

            // assert
            expect(component.tubeId).toBe('tube1');
            expect(component.isNewTube).toBe(false);
            expect(firebaseTubeService.getTubeById).toHaveBeenCalledWith('tube1');
            expect(analyticsService.logTubeView).toHaveBeenCalledWith('tube1');
        });

        it('should create new tube when tubeId is "new"', () => {
            // arrange
            (route.snapshot.paramMap.get as jasmine.Spy).and.returnValue('new');
            authService.getCurrentUser.and.returnValue(mockUser);

            // act
            component.ngOnInit();

            // assert
            expect(component.isNewTube).toBe(true);
            expect(component.tube).toBeTruthy();
            expect(component.tube?.name).toBe('');
            expect(component.tube?.type).toBe('Triode');
            expect(component.tube?.owner).toBe('user123');
        });

        it('should handle error when tube not found', () => {
            // arrange
            firebaseTubeService.getTubeById.and.returnValue(of(null));
            spyOn(console, 'error');

            // act
            component.ngOnInit();

            // assert
            expect(console.error).toHaveBeenCalledWith('Tube not found');
            expect(toastService.error).toHaveBeenCalledWith('Tube not found');
            expect(router.navigate).toHaveBeenCalledWith(['/tube']);
        });

        it('should handle error when loading tube fails', () => {
            // arrange
            const error = new Error('Load error');
            firebaseTubeService.getTubeById.and.returnValue(throwError(() => error));
            spyOn(console, 'error');

            // act
            component.ngOnInit();

            // assert
            expect(console.error).toHaveBeenCalledWith('Error loading tube:', error);
            expect(toastService.error).toHaveBeenCalledWith('Error loading tube');
            expect(router.navigate).toHaveBeenCalledWith(['/tube']);
        });

        it('should navigate to tube list when no tubeId provided', () => {
            // arrange
            (route.snapshot.paramMap.get as jasmine.Spy).and.returnValue(null);
            spyOn(console, 'error');

            // act
            component.ngOnInit();

            // assert
            expect(console.error).toHaveBeenCalledWith('No tube ID provided');
            expect(router.navigate).toHaveBeenCalledWith(['/tube']);
        });
    });

    describe('saveTube', () => {
        beforeEach(() => {
            component.tube = { ...mockTube };
            component.isNewTube = false;
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.isOwner.and.returnValue(true);
        });

        it('should save new tube', () => {
            // arrange
            component.isNewTube = true;
            component.tube = { ...mockTube, id: '' };
            const savedTube = { ...mockTube, id: 'newId' };
            firebaseTubeService.saveTube.and.returnValue(of(savedTube));

            // act
            component.saveTube();

            // assert
            expect(firebaseTubeService.saveTube).toHaveBeenCalled();
            expect(toastService.success).toHaveBeenCalledWith('Tube "ECC83" created successfully!');
            expect(analyticsService.logTubeSave).toHaveBeenCalledWith('newId', false);
            expect(router.navigate).toHaveBeenCalledWith(['/tube', 'newId']);
        });

        it('should update existing tube', () => {
            // arrange
            component.isNewTube = false;
            const updatedTube = { ...mockTube };
            firebaseTubeService.updateTube.and.returnValue(of(updatedTube));

            // act
            component.saveTube();

            // assert
            expect(firebaseTubeService.updateTube).toHaveBeenCalledWith(mockTube);
            expect(toastService.success).toHaveBeenCalledWith('Tube "ECC83" updated successfully!');
            expect(analyticsService.logTubeSave).toHaveBeenCalledWith('tube1', true);
        });

        it('should not save when tube is null', () => {
            // arrange
            component.tube = null;

            // act
            component.saveTube();

            // assert
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should show error when user is not authenticated', () => {
            // arrange
            authService.isAuthenticated.and.returnValue(false);

            // act
            component.saveTube();

            // assert
            expect(toastService.error).toHaveBeenCalledWith('You must be signed in to save tubes.');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
        });

        it('should validate required tube name', () => {
            // arrange
            component.tube!.name = '';

            // act
            component.saveTube();

            // assert
            expect(toastService.error).toHaveBeenCalledWith('Tube name is required.');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
        });

        it('should validate tube name is not whitespace only', () => {
            // arrange
            component.tube!.name = '   ';

            // act
            component.saveTube();

            // assert
            expect(toastService.error).toHaveBeenCalledWith('Tube name is required.');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
        });

        it('should accept a valid https datasheet url when saving', () => {
            // arrange
            const datasheetUrl = 'https://example.com/datasheet.pdf';
            component.tube = { ...mockTube, datasheetUrl };
            const updatedTube = { ...mockTube, datasheetUrl };
            firebaseTubeService.updateTube.and.returnValue(of(updatedTube));
            // act
            component.saveTube();
            // assert
            expect(firebaseTubeService.updateTube).toHaveBeenCalledWith({ ...mockTube, datasheetUrl });
            expect(toastService.error).not.toHaveBeenCalled();
        });

        it('should reject a javascript datasheet url when saving', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'javascript:alert(1)' };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should reject a data datasheet url when saving', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'data:text/html,<script>alert(1)</script>' };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should reject a relative datasheet url when saving', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: '/datasheets/ecc83.pdf' };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should treat blank datasheet urls as empty when saving', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: '   ' };
            const updatedTube = { ...mockTube, datasheetUrl: '' };
            firebaseTubeService.updateTube.and.returnValue(of(updatedTube));
            // act
            component.saveTube();
            // assert
            expect(firebaseTubeService.updateTube).toHaveBeenCalledWith({ ...mockTube, datasheetUrl: '' });
        });

        it('should trim a valid datasheet url when saving', () => {
            // arrange
            const trimmedDatasheetUrl = 'https://example.com/datasheet.pdf';
            component.tube = { ...mockTube, datasheetUrl: `  ${trimmedDatasheetUrl}  ` };
            const updatedTube = { ...mockTube, datasheetUrl: trimmedDatasheetUrl };
            firebaseTubeService.updateTube.and.returnValue(of(updatedTube));
            // act
            component.saveTube();
            // assert
            expect(firebaseTubeService.updateTube).toHaveBeenCalledWith({ ...mockTube, datasheetUrl: trimmedDatasheetUrl });
        });

        it('should reject a malformed datasheet url when saving', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'http://' };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should reject an http datasheet url when saving', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'http://example.com/datasheet.pdf' };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should reject a tube with an invalid electrical specification when saving', () => {
            // arrange
            component.tube = { ...mockTube, maximumPlateVoltage: '300' as unknown as number };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Invalid numeric value for maximumPlateVoltage.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should reject a tube with too many files when saving', () => {
            // arrange
            component.tube = {
                ...mockTube,
                files: Array.from({ length: 21 }, (_, index) => ({
                    ...mockTubeFile,
                    name: `file-${index}.utd`
                }))
            };
            // act
            component.saveTube();
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Tube can have at most 20 files.');
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
        });

        it('should handle error when saving new tube fails', () => {
            // arrange
            component.isNewTube = true;
            component.tube = { ...mockTube, id: '' };
            const error = new Error('Save error');
            firebaseTubeService.saveTube.and.returnValue(throwError(() => error));
            spyOn(console, 'error');

            // act
            component.saveTube();

            // assert
            expect(console.error).toHaveBeenCalledWith('Error saving tube:', error);
            expect(toastService.error).toHaveBeenCalledWith('Error saving tube. Please try again.');
        });

        it('should handle error when updating tube fails', () => {
            // arrange
            component.isNewTube = false;
            const error = new Error('Update error');
            firebaseTubeService.updateTube.and.returnValue(throwError(() => error));
            spyOn(console, 'error');

            // act
            component.saveTube();

            // assert
            expect(console.error).toHaveBeenCalledWith('Error updating tube:', error);
            expect(toastService.error).toHaveBeenCalledWith('Error updating tube. Please try again.');
        });

        it('should not update a tube owned by another user', () => {
            // arrange
            component.isNewTube = false;
            firebaseTubeService.isOwner.and.returnValue(false);

            // act
            component.saveTube();

            // assert
            expect(firebaseTubeService.updateTube).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('You can only update tubes that you created.');
        });
    });

    describe('deleteTube', () => {
        beforeEach(() => {
            component.tube = { ...mockTube };
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.isOwner.and.returnValue(true);
        });

        it('should delete tube when user is owner', () => {
            // arrange
            firebaseTubeService.deleteTube.and.returnValue(of(true));
            let confirmCallback: (() => void) | undefined;
            toastService.confirm.and.callFake((message: string, onConfirm: () => void) => {
                confirmCallback = onConfirm;
            });

            // act
            component.deleteTube();
            if (confirmCallback) {
                confirmCallback();
            }

            // assert
            expect(toastService.confirm).toHaveBeenCalled();
            expect(toastService.success).toHaveBeenCalledWith('Tube "ECC83" deleted successfully!');
            expect(router.navigate).toHaveBeenCalledWith(['/tube']);
        });

        it('should not delete when tube is null', () => {
            // arrange
            component.tube = null;

            // act
            component.deleteTube();

            // assert
            expect(toastService.confirm).not.toHaveBeenCalled();
            expect(firebaseTubeService.deleteTube).not.toHaveBeenCalled();
        });

        it('should not delete when tube has no id', () => {
            // arrange
            component.tube = { ...mockTube, id: '' };

            // act
            component.deleteTube();

            // assert
            expect(toastService.confirm).not.toHaveBeenCalled();
            expect(firebaseTubeService.deleteTube).not.toHaveBeenCalled();
        });

        it('should show error when user is not authenticated', () => {
            // arrange
            authService.isAuthenticated.and.returnValue(false);

            // act
            component.deleteTube();

            // assert
            expect(toastService.error).toHaveBeenCalledWith('You must be signed in to delete tubes.');
            expect(toastService.confirm).not.toHaveBeenCalled();
        });

        it('should show error when user is not owner', () => {
            // arrange
            firebaseTubeService.isOwner.and.returnValue(false);

            // act
            component.deleteTube();

            // assert
            expect(toastService.error).toHaveBeenCalledWith('You can only delete tubes that you created.');
            expect(toastService.confirm).not.toHaveBeenCalled();
        });

        it('should handle error when deletion fails', () => {
            // arrange
            const error = new Error('Delete error');
            firebaseTubeService.deleteTube.and.returnValue(throwError(() => error));
            let confirmCallback: (() => void) | undefined;
            toastService.confirm.and.callFake((message: string, onConfirm: () => void) => {
                confirmCallback = onConfirm;
            });
            spyOn(console, 'error');

            // act
            component.deleteTube();
            if (confirmCallback) {
                confirmCallback();
            }

            // assert
            expect(console.error).toHaveBeenCalledWith('Error deleting tube:', error);
            expect(toastService.error).toHaveBeenCalledWith('Error deleting tube. Please try again.');
        });
    });

    describe('resetForm', () => {
        it('should create new tube when isNewTube is true', () => {
            // arrange
            component.isNewTube = true;
            authService.getCurrentUser.and.returnValue(mockUser);

            // act
            component.resetForm();

            // assert
            expect(component.tube).toBeTruthy();
            expect(component.tube?.name).toBe('');
            expect(component.tube?.type).toBe('Triode');
        });

        it('should reload tube when isNewTube is false', () => {
            // arrange
            component.isNewTube = false;
            component.tubeId = 'tube1';
            firebaseTubeService.getTubeById.and.returnValue(of(mockTube));

            // act
            component.resetForm();

            // assert
            expect(firebaseTubeService.getTubeById).toHaveBeenCalledWith('tube1');
        });
    });

    describe('isFormValid', () => {
        it('should return true when tube has name and type', () => {
            // arrange
            component.tube = { ...mockTube };

            // act
            const isValid = component.isFormValid();

            // assert
            expect(isValid).toBe(true);
        });

        it('should return false when tube is null', () => {
            // arrange
            component.tube = null;

            // act
            const isValid = component.isFormValid();

            // assert
            expect(isValid).toBe(false);
        });

        it('should return false when tube has no name', () => {
            // arrange
            component.tube = { ...mockTube, name: '' };

            // act
            const isValid = component.isFormValid();

            // assert
            expect(isValid).toBe(false);
        });

        it('should return false when tube has no type', () => {
            // arrange
            component.tube = { ...mockTube, type: '' as 'Triode' | 'Pentode' | 'Tetrode' };

            // act
            const isValid = component.isFormValid();

            // assert
            expect(isValid).toBe(false);
        });
    });

    describe('getTypeBadgeClass', () => {
        it('should return bg-success for Triode', () => {
            // act
            const badgeClass = component.getTypeBadgeClass('Triode');

            // assert
            expect(badgeClass).toBe('bg-success');
        });

        it('should return bg-info for Pentode', () => {
            // act
            const badgeClass = component.getTypeBadgeClass('Pentode');

            // assert
            expect(badgeClass).toBe('bg-info');
        });

        it('should return bg-warning text-dark for Tetrode', () => {
            // act
            const badgeClass = component.getTypeBadgeClass('Tetrode');

            // assert
            expect(badgeClass).toBe('bg-warning text-dark');
        });

        it('should return bg-secondary for unknown type', () => {
            // act
            const badgeClass = component.getTypeBadgeClass('Unknown');

            // assert
            expect(badgeClass).toBe('bg-secondary');
        });
    });

    describe('formatDate', () => {
        it('should format date string correctly', () => {
            // arrange
            const dateString = '2023-10-15';

            // act
            const formatted = component.formatDate(dateString);

            // assert
            expect(formatted).toMatch(/October 1\d, 2023/);
        });
    });

    describe('canSave', () => {
        it('should return true when creating a new tube as an authenticated user', () => {
            // arrange
            component.tube = { ...mockTube, id: '' };
            component.isNewTube = true;
            authService.isAuthenticated.and.returnValue(true);

            // act
            const result = component.canSave();

            // assert
            expect(result).toBe(true);
        });

        it('should return true when updating a tube owned by the user', () => {
            // arrange
            component.tube = { ...mockTube };
            component.isNewTube = false;
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.isOwner.and.returnValue(true);

            // act
            const result = component.canSave();

            // assert
            expect(result).toBe(true);
        });

        it('should return false when updating a tube owned by another user', () => {
            // arrange
            component.tube = { ...mockTube };
            component.isNewTube = false;
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.isOwner.and.returnValue(false);

            // act
            const result = component.canSave();

            // assert
            expect(result).toBe(false);
        });

        it('should return false when user is not authenticated', () => {
            // arrange
            component.tube = { ...mockTube };
            component.isNewTube = true;
            authService.isAuthenticated.and.returnValue(false);

            // act
            const result = component.canSave();

            // assert
            expect(result).toBe(false);
        });

        it('should return false when tube is null', () => {
            // arrange
            component.tube = null;
            authService.isAuthenticated.and.returnValue(true);

            // act
            const result = component.canSave();

            // assert
            expect(result).toBe(false);
        });
    });

    describe('canDelete', () => {
        it('should return true when user is authenticated and is owner', () => {
            // arrange
            component.tube = { ...mockTube };
            component.isNewTube = false;
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.isOwner.and.returnValue(true);

            // act
            const result = component.canDelete();

            // assert
            expect(result).toBe(true);
        });

        it('should return false when user is not authenticated', () => {
            // arrange
            component.tube = { ...mockTube };
            authService.isAuthenticated.and.returnValue(false);

            // act
            const result = component.canDelete();

            // assert
            expect(result).toBe(false);
        });

        it('should return false when tube is null', () => {
            // arrange
            component.tube = null;
            authService.isAuthenticated.and.returnValue(true);

            // act
            const result = component.canDelete();

            // assert
            expect(result).toBe(false);
        });

        it('should return false when isNewTube is true', () => {
            // arrange
            component.tube = { ...mockTube };
            component.isNewTube = true;
            authService.isAuthenticated.and.returnValue(true);

            // act
            const result = component.canDelete();

            // assert
            expect(result).toBe(false);
        });

        it('should return false when user is not owner', () => {
            // arrange
            component.tube = { ...mockTube };
            component.isNewTube = false;
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.isOwner.and.returnValue(false);

            // act
            const result = component.canDelete();

            // assert
            expect(result).toBe(false);
        });
    });

    describe('duplicateTube', () => {
        it('should show info toast for future implementation', () => {
            // arrange
            component.tube = { ...mockTube };

            // act
            component.duplicateTube();

            // assert
            expect(toastService.info).toHaveBeenCalledWith('Duplicate functionality will be implemented in future updates.');
        });

        it('should not show toast when tube is null', () => {
            // arrange
            component.tube = null;

            // act
            component.duplicateTube();

            // assert
            expect(toastService.info).not.toHaveBeenCalled();
        });
    });

    describe('exportTube', () => {
        it('should export tube as JSON file', () => {
            // arrange
            component.tube = { ...mockTube };
            const mockAnchor = {
                href: '',
                download: '',
                click: jasmine.createSpy('click')
            } as unknown as HTMLAnchorElement;
            const createElementSpy = spyOn(document, 'createElement').and.returnValue(mockAnchor);
            const createObjectURLSpy = spyOn(URL, 'createObjectURL').and.returnValue('blob:url');
            const revokeObjectURLSpy = spyOn(URL, 'revokeObjectURL');
            spyOn(document.body, 'appendChild');
            spyOn(document.body, 'removeChild');

            // act
            component.exportTube();

            // assert
            expect(createElementSpy).toHaveBeenCalledWith('a');
            expect(createObjectURLSpy).toHaveBeenCalled();
            expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:url');
            expect(toastService.success).toHaveBeenCalledWith('Tube "ECC83" exported successfully!', 'Export Complete');
        });

        it('should not export when tube is null', () => {
            // arrange
            component.tube = null;
            const createElementSpy = spyOn(document, 'createElement');

            // act
            component.exportTube();

            // assert
            expect(createElementSpy).not.toHaveBeenCalled();
        });

        it('should export tube when the header export button is clicked', () => {
            // arrange
            firebaseTubeService.getTubeById.and.returnValue(of(mockTube));
            fixture.detectChanges();
            spyOn(component, 'exportTube');
            const exportButton = fixture.nativeElement.querySelector('button[title="Export Tube as JSON"]') as HTMLButtonElement;
            // act
            exportButton.click();
            // assert
            expect(component.exportTube).toHaveBeenCalled();
        });
    });

    describe('importTubeJson', () => {
        it('should import an exported tube as a new tube owned by the current user', async () => {
            // arrange
            const exportedTube: TubeInformation = {
                ...mockTube,
                id: 'old-id',
                owner: 'other-user',
                files: [mockTubeFile],
                triodeModelParameters: { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, calculatedOn: '2023-10-01T12:00:00Z', rmse: 0.5 }
            };
            component.tube = exportedTube;
            const mockAnchor = {
                href: '',
                download: '',
                click: jasmine.createSpy('click')
            } as unknown as HTMLAnchorElement;
            spyOn(document, 'createElement').and.returnValue(mockAnchor);
            let exportedBlob: Blob | undefined;
            spyOn(URL, 'createObjectURL').and.callFake((blob: Blob | MediaSource) => {
                exportedBlob = blob as Blob;
                return 'blob:url';
            });
            spyOn(URL, 'revokeObjectURL');
            spyOn(document.body, 'appendChild');
            spyOn(document.body, 'removeChild');
            component.exportTube();
            const exportedJson = await exportedBlob!.text();
            authService.isAuthenticated.and.returnValue(true);
            authService.getCurrentUser.and.returnValue(mockUser);
            const savedTube: TubeInformation = {
                ...exportedTube,
                id: 'new-id',
                owner: 'user123',
                lastUpdatedOn: '2026-12-30'
            };
            firebaseTubeService.saveTube.and.returnValue(of(savedTube));
            const file = new File([exportedJson], 'ECC83.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(firebaseTubeService.saveTube).toHaveBeenCalled();
            const importedPayload = firebaseTubeService.saveTube.calls.mostRecent().args[0];
            expect(importedPayload.name).toBe('ECC83');
            expect(importedPayload.owner).toBe('user123');
            expect(importedPayload.files).toEqual([mockTubeFile]);
            expect(importedPayload.triodeModelParameters).toEqual(exportedTube.triodeModelParameters);
            expect('id' in importedPayload).toBeFalse();
            expect(toastService.success).toHaveBeenCalledWith('Tube "ECC83" imported successfully!', 'Import Complete');
            expect(analyticsService.logTubeUpload).toHaveBeenCalledWith('.json', 'Triode');
            expect(router.navigate).toHaveBeenCalledWith(['/tube', 'new-id']);
            expect(component.tube).toBe(savedTube);
            expect(component.tubeId).toBe('new-id');
            expect(component.isNewTube).toBeFalse();
            expect(component.selectedFileForPlot).toBeNull();
            expect(component.activeTab).toBe('plot');
            expect(component.isImportingTube).toBeFalse();
        });

        it('should invoke importTubeJson when a json file is selected in the import tab', () => {
            // arrange
            authService.isAuthenticated.and.returnValue(true);
            firebaseTubeService.getTubeById.and.returnValue(of(mockTube));
            fixture.detectChanges();
            const input = fixture.nativeElement.querySelector('#jsonFile') as HTMLInputElement;
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(new File(['{}'], 'tube.json', { type: 'application/json' }));
            input.files = dataTransfer.files;
            const importSpy = spyOn(component, 'importTubeJson').and.resolveTo();
            // act
            input.dispatchEvent(new Event('change'));
            // assert
            expect(importSpy).toHaveBeenCalledWith(jasmine.any(File));
            expect(importSpy.calls.mostRecent().args[0].name).toBe('tube.json');
            expect(input.value).toBe('');
        });

        it('should disable the json file input and show a hint when signed out', () => {
            // arrange
            authService.isAuthenticated.and.returnValue(false);
            firebaseTubeService.getTubeById.and.returnValue(of(mockTube));
            // act
            fixture.detectChanges();
            // assert
            const input = fixture.nativeElement.querySelector('#jsonFile') as HTMLInputElement;
            expect(input.disabled).toBeTrue();
            expect(fixture.nativeElement.textContent).toContain('Sign in to import tubes');
        });

        it('should reject import when the user is not signed in', async () => {
            // arrange
            authService.isAuthenticated.and.returnValue(false);
            authService.getCurrentUser.and.returnValue(null);
            const file = new File([JSON.stringify(mockTube)], 'tube.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('You must be signed in to import tubes.');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
            expect(component.isImportingTube).toBeFalse();
        });

        it('should reject malformed json with an error toast', async () => {
            // arrange
            authService.isAuthenticated.and.returnValue(true);
            authService.getCurrentUser.and.returnValue(mockUser);
            const file = new File(['{"name":'], 'broken.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Invalid JSON file. Please select a tube JSON export.', 'Import Failed');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
            expect(component.isImportingTube).toBeFalse();
        });

        it('should reject invalid tube schema with an error toast', async () => {
            // arrange
            authService.isAuthenticated.and.returnValue(true);
            authService.getCurrentUser.and.returnValue(mockUser);
            component.tube = { ...mockTube };
            component.tubeId = 'tube1';
            const invalidTube = { ...mockTube, name: '' };
            const file = new File([JSON.stringify(invalidTube)], 'invalid.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Tube name is required', 'Import Failed');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
            expect(component.isImportingTube).toBeFalse();
            expect(component.tube?.name).toBe('ECC83');
            expect(component.tubeId).toBe('tube1');
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('should reject oversized json with an error toast', async () => {
            // arrange
            authService.isAuthenticated.and.returnValue(true);
            authService.getCurrentUser.and.returnValue(mockUser);
            const points = Array.from({ length: 16000 }, (_, index) => ({ index, ip: 0, eg: 0, ep: 0, es: 0, is: 0, eh: 0 }));
            const oversizedTube = {
                ...mockTube,
                files: [
                    {
                        name: 'oversized.utd',
                        measurementType: 'IP_VA_VG_VH',
                        measurementTypeLabel: 'Ia(Va, Vg)',
                        egOffset: 0,
                        series: [{ points }]
                    }
                ]
            };
            const file = new File([JSON.stringify(oversizedTube)], 'oversized.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Tube data is too large to save (maximum 900000 bytes).', 'Import Failed');
            expect(firebaseTubeService.saveTube).not.toHaveBeenCalled();
            expect(component.isImportingTube).toBeFalse();
        });

        it('should show an error toast when the save request fails', async () => {
            // arrange
            authService.isAuthenticated.and.returnValue(true);
            authService.getCurrentUser.and.returnValue(mockUser);
            component.tube = { ...mockTube };
            component.tubeId = 'tube1';
            firebaseTubeService.saveTube.and.returnValue(throwError(() => new Error('Save error')));
            spyOn(console, 'error');
            const file = new File([JSON.stringify(mockTube)], 'tube.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Error importing tube. Please try again.');
            expect(component.isImportingTube).toBeFalse();
            expect(component.tube?.name).toBe('ECC83');
            expect(component.tubeId).toBe('tube1');
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('should show an error toast when saving throws synchronously', async () => {
            // arrange
            authService.isAuthenticated.and.returnValue(true);
            authService.getCurrentUser.and.returnValue(mockUser);
            firebaseTubeService.saveTube.and.throwError(new Error('Validation error'));
            spyOn(console, 'error');
            const file = new File([JSON.stringify(mockTube)], 'tube.json', { type: 'application/json' });
            // act
            await component.importTubeJson(file);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Error importing tube. Please try again.');
            expect(component.isImportingTube).toBeFalse();
        });
    });

    describe('removeFile', () => {
        beforeEach(() => {
            component.tube = { ...mockTube, files: [mockTubeFile] };
        });

        it('should remove file after confirmation', () => {
            // arrange
            let confirmCallback: (() => void) | undefined;
            toastService.confirm.and.callFake((message: string, onConfirm: () => void) => {
                confirmCallback = onConfirm;
            });

            // act
            component.removeFile(0);
            if (confirmCallback) {
                confirmCallback();
            }

            // assert
            expect(toastService.confirm).toHaveBeenCalled();
            expect(component.tube?.files.length).toBe(0);
            expect(toastService.success).toHaveBeenCalledWith('File "test.utd" removed successfully.');
        });

        it('should not remove file with invalid index', () => {
            // arrange
            const initialLength = component.tube!.files.length;

            // act
            component.removeFile(-1);

            // assert
            expect(component.tube?.files.length).toBe(initialLength);
            expect(toastService.confirm).not.toHaveBeenCalled();
        });

        it('should not remove file when index is out of bounds', () => {
            // arrange
            const initialLength = component.tube!.files.length;

            // act
            component.removeFile(10);

            // assert
            expect(component.tube?.files.length).toBe(initialLength);
            expect(toastService.confirm).not.toHaveBeenCalled();
        });

        it('should not remove when tube is null', () => {
            // arrange
            component.tube = null;

            // act
            component.removeFile(0);

            // assert
            expect(toastService.confirm).not.toHaveBeenCalled();
        });
    });

    describe('uploadFiles', () => {
        it('should show the parser error when the Curve header is missing', async () => {
            // arrange
            spyOn(window, 'setTimeout');
            spyOn(console, 'error');
            component.tube = { ...mockTube, files: [] };
            const file = new File(['Point\tIa (mA)\n1\t0.5\n'], 'missing-curve.utd', { type: 'text/plain' });
            // act
            await component.uploadFiles([file]);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Error processing file "missing-curve.utd": Line 1: missing required column "Curve".');
            expect(component.tube?.files.length).toBe(0);
            expect(toastService.success).not.toHaveBeenCalled();
            expect(analyticsService.logTubeUpload).not.toHaveBeenCalled();
        });

        it('should show the parser error with line number for an invalid row', async () => {
            // arrange
            spyOn(window, 'setTimeout');
            spyOn(console, 'error');
            component.tube = { ...mockTube, files: [] };
            const file = new File(['Point\tCurve\tIa (mA)\n1\t1\t0.5\n2\t1\t12abc\n'], 'invalid-row.utd', { type: 'text/plain' });
            // act
            await component.uploadFiles([file]);
            // assert
            expect(toastService.error).toHaveBeenCalledWith('Error processing file "invalid-row.utd": Line 3: invalid number "12abc" in column "Ia (mA)".');
            expect(component.tube?.files.length).toBe(0);
            expect(toastService.success).not.toHaveBeenCalled();
        });

        it('should add a valid tab-delimited file and show success', async () => {
            // arrange
            spyOn(window, 'setTimeout');
            component.tube = { ...mockTube, files: [] };
            const file = new File(['Point\tCurve\tIa (mA)\tVg (V)\tVa (V)\n1\t1\t0.5\t-2\t100\n'], 'valid.utd', { type: 'text/plain' });
            // act
            await component.uploadFiles([file]);
            // assert
            expect(component.tube?.files.length).toBe(1);
            expect(component.tube?.files[0].name).toBe('valid.utd');
            expect(toastService.success).toHaveBeenCalledWith('Successfully processed 1 of 1 files.');
            expect(toastService.error).not.toHaveBeenCalled();
            expect(analyticsService.logTubeUpload).toHaveBeenCalledWith('.utd', 'Triode');
        });

        it('should process a mixed batch and report an error only for the invalid file', async () => {
            // arrange
            spyOn(window, 'setTimeout');
            spyOn(console, 'error');
            component.tube = { ...mockTube, files: [] };
            const validFile = new File(['Point\tCurve\tIa (mA)\n1\t1\t0.5\n'], 'good.utd', { type: 'text/plain' });
            const invalidFile = new File(['Point\tIa (mA)\n1\t0.5\n'], 'bad.utd', { type: 'text/plain' });
            // act
            await component.uploadFiles([validFile, invalidFile]);
            // assert
            expect(component.tube?.files.length).toBe(1);
            expect(component.tube?.files[0].name).toBe('good.utd');
            expect(toastService.error).toHaveBeenCalledWith('Error processing file "bad.utd": Line 1: missing required column "Curve".');
            expect(toastService.success).toHaveBeenCalledWith('Successfully processed 1 of 2 files.');
        });
    });

    describe('viewFileData', () => {
        it('should display file information', () => {
            // act
            component.viewFileData(mockTubeFile);
            // assert
            expect(toastService.info).toHaveBeenCalledWith(
                jasmine.stringContaining('test.utd'),
                'File Information'
            );
        });

        it('should include grid offset in message when egOffset is not zero', () => {
            // arrange
            const fileWithOffset = { ...mockTubeFile, egOffset: 5 };

            // act
            component.viewFileData(fileWithOffset);

            // assert
            expect(toastService.info).toHaveBeenCalledWith(
                jasmine.stringContaining('Grid Offset: 5V'),
                'File Information'
            );
        });
    });

    describe('getTotalPointsCount', () => {
        it('should return total points count', () => {
            // act
            const count = component.getTotalPointsCount(mockTubeFile);

            // assert
            expect(count).toBe(2);
        });

        it('should return zero for file with no series', () => {
            // arrange
            const emptyFile = { ...mockTubeFile, series: [] };

            // act
            const count = component.getTotalPointsCount(emptyFile);

            // assert
            expect(count).toBe(0);
        });
    });

    describe('plotFile', () => {
        it('should select file and switch to plot tab', () => {
            // act
            component.plotFile(mockTubeFile);

            // assert
            expect(component.selectedFileForPlot).toBe(mockTubeFile);
            expect(component.activeTab).toBe('plot');
            expect(analyticsService.logPlotGeneration).toHaveBeenCalled();
        });

        it('should show warning for unknown measurement type', () => {
            // arrange
            const unknownFile = { ...mockTubeFile, measurementType: 'UNKNOWN' };

            // act
            component.plotFile(unknownFile);

            // assert
            expect(toastService.warning).toHaveBeenCalledWith(
                'Cannot plot file: measurement type could not be determined. Please check the file format.',
                'Unknown File Type'
            );
            expect(component.selectedFileForPlot).toBeNull();
        });
    });

    describe('selectFileForPlot', () => {
        it('should select file for plotting', () => {
            // act
            component.selectFileForPlot(mockTubeFile);

            // assert
            expect(component.selectedFileForPlot).toBe(mockTubeFile);
        });

        it('should show warning for unknown measurement type', () => {
            // arrange
            const unknownFile = { ...mockTubeFile, measurementType: 'UNKNOWN' };

            // act
            component.selectFileForPlot(unknownFile);

            // assert
            expect(toastService.warning).toHaveBeenCalled();
            expect(component.selectedFileForPlot).toBeNull();
        });
    });

    describe('clearSelectedFile', () => {
        it('should clear selected file', () => {
            // arrange
            component.selectedFileForPlot = mockTubeFile;

            // act
            component.clearSelectedFile();

            // assert
            expect(component.selectedFileForPlot).toBeNull();
        });
    });

    describe('Tab management', () => {
        it('should set active tab', () => {
            // act
            component.setActiveTab('plot');

            // assert
            expect(component.activeTab).toBe('plot');
        });

        it('should check if tab is active', () => {
            // arrange
            component.activeTab = 'plot';

            // act & assert
            expect(component.isTabActive('plot')).toBe(true);
            expect(component.isTabActive('upload')).toBe(false);
        });
    });

    describe('Electrical Specifications', () => {
        it('should toggle electrical specs expanded state', () => {
            // arrange
            component.isElectricalSpecsExpanded = false;

            // act
            component.toggleElectricalSpecs();

            // assert
            expect(component.isElectricalSpecsExpanded).toBe(true);

            // act
            component.toggleElectricalSpecs();

            // assert
            expect(component.isElectricalSpecsExpanded).toBe(false);
        });

        it('should open valid https datasheet url with noopener and noreferrer', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'https://example.com/datasheet' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).toHaveBeenCalledWith('https://example.com/datasheet', '_blank', 'noopener,noreferrer');
            expect(toastService.error).not.toHaveBeenCalled();
        });

        it('should reject an http datasheet url when opening', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'http://example.com/datasheet' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
        });

        it('should reject a javascript datasheet url when opening', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'javascript:alert(1)' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
        });

        it('should reject a data datasheet url when opening', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'data:text/html,<script>alert(1)</script>' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
        });

        it('should reject a relative datasheet url when opening', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: '/datasheets/ecc83.pdf' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
        });

        it('should reject a malformed datasheet url when opening', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: 'http://' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).not.toHaveBeenCalled();
            expect(toastService.error).toHaveBeenCalledWith('Datasheet URL must use https://.');
        });

        it('should trim a valid datasheet url before opening', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: '  https://example.com/datasheet  ' };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).toHaveBeenCalledWith('https://example.com/datasheet', '_blank', 'noopener,noreferrer');
        });

        it('should not open when datasheetUrl is undefined', () => {
            // arrange
            component.tube = { ...mockTube, datasheetUrl: undefined };
            spyOn(window, 'open');
            // act
            component.openDatasheetUrl();
            // assert
            expect(window.open).not.toHaveBeenCalled();
            expect(toastService.error).not.toHaveBeenCalled();
        });
    });
});

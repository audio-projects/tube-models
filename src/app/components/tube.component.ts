import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
    AfterViewInit,
    ChangeDetectorRef,
    Component,
    ElementRef,
    inject,
    OnDestroy,
    OnInit,
    ViewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AnalyticsService } from '../services/analytics.service';
import { AuthService } from '../services/auth.service';
import { DATASHEET_URL_ERROR_MESSAGE, getSafeDatasheetUrl } from '../services/datasheet-url';
import { CommonModule } from '@angular/common';
import { DerkEPentodeModelParametersComponent } from './derke-pentode-model-parameters.component';
import { DerkPentodeModelParametersComponent } from './derk-pentode-model-parameters.component';
import { File as TubeFile, Series } from '../files';
import { parseUtdFile } from '../services/file-parser-service';
import { FirebaseTubeService } from '../services/firebase-tube.service';
import { parseImportedTube } from '../services/tube-import';
import { validateTubeForSave } from '../services/tube-validation';
import { FormsModule } from '@angular/forms';
import { LoggerService } from '../services/logger.service';
import { NormanKorenPentodeModelParametersComponent } from './norman-koren-pentode-model-parameters.component';
import { NormanKorenTriodeModelParametersComponent } from './norman-koren-triode-model-parameters.component';
import { UTracerService } from '../services/utracer.service';
import { ToastService } from '../services/toast.service';
import { TubeInformation } from './tube-information';
import { TubePlotComponent } from './tube-plot.component';
import { UTracerComponent } from './utracer.component';

@Component({
    selector: 'app-tube',
    templateUrl: './tube.component.html',
    styleUrl: './tube.component.scss',
    imports: [FormsModule, CommonModule, RouterLink, TubePlotComponent, NormanKorenPentodeModelParametersComponent, NormanKorenTriodeModelParametersComponent, DerkPentodeModelParametersComponent, DerkEPentodeModelParametersComponent, UTracerComponent],
})
export class TubeComponent implements OnInit, AfterViewInit, OnDestroy {

    @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

    tubeId: string | null = null;
    tube: TubeInformation | null = null;
    isNewTube = false;
    uploadProgress = 0;
    // track the active tab
    activeTab = 'upload';
    // track the file selected for plotting
    selectedFileForPlot: TubeFile | null = null;
    isCalculatingTriodeParameters = false;
    isCalculatingPentodeParameters = false;
    isCalculatingDerkParameters = false;
    isCalculatingDerkEParameters = false;
    // track the collapsible electrical specifications section
    isElectricalSpecsExpanded = false;
    // track json import state
    isImportingTube = false;
    // track serial import state
    isSerialImporting = false;
    // track serial import progress text
    serialImportProgress = '';
    // control the uTracer import modal
    showUTracerModal = false;
    // track serial connection status
    isSerialConnected = false;
    // track whether Web Serial API support was detected
    isSerialSupported = false;

    // inject application services
    private analyticsService = inject(AnalyticsService);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private firebaseTubeService = inject(FirebaseTubeService);
    private authService = inject(AuthService);
    private toastService = inject(ToastService);
    private logger = inject(LoggerService);
    private uTracerService = inject(UTracerService);
    private cdr = inject(ChangeDetectorRef);

    constructor() {
        // refresh ownership-dependent actions when auth state changes
        this.authService.user$
            .pipe(takeUntilDestroyed())
            .subscribe(() => this.cdr.markForCheck());
        // keep serial connection state in sync with the service
        this.uTracerService.connectionState$
            .pipe(takeUntilDestroyed())
            .subscribe(connected => {
                // close the uTracer dialog when an active connection is lost
                if (this.isSerialConnected && !connected)
                    this.showUTracerModal = false;
                // update connection state
                this.isSerialConnected = connected;
                // refresh view after async state change
                this.cdr.markForCheck();
            });
    }

    ngOnInit() {
        // tube id from route
        this.tubeId = this.route.snapshot.paramMap.get('id');
        // new tube flag
        this.isNewTube = this.tubeId === 'new';
        // check if Web Serial API is supported (do this once on init)
        this.isSerialSupported = this.uTracerService.isSupported();
        // load or create tube
        if (this.isNewTube)
            this.tube = this.createNewTube();
        else
            this.loadTube(this.tubeId);
    }

    ngAfterViewInit() {
        // listen for file input changes
        if (this.fileInput)
            this.fileInput.nativeElement.addEventListener('change', this.onFileSelected.bind(this));
    }

    ngOnDestroy() {
        // disconnect serial port if connected
        if (this.uTracerService.isConnected()) {
            // disconnect
            this.uTracerService.disconnect()
                // ignore errors
                .catch((error: unknown) => {
                    // log error
                    console.error('Error disconnecting serial port on component destroy: ', error);
                });
        }
    }

    private createNewTube(): TubeInformation {
        const newTube: TubeInformation = {
            id: '',
            name: '',
            manufacturer: '',
            comments: '',
            lastUpdatedOn: new Date().toISOString().split('T')[0],
            type: 'Triode',
            files: [],
            // set the owner for new tubes
            owner: this.authService.getCurrentUser()?.uid
        };
        // set default tab based on files
        this.setDefaultTab(newTube);
        return newTube;
    }

    private loadTube(tubeId: string | null) {
        // check tubeId is present
        if (tubeId) {
            // load tube from Firebase
            this.firebaseTubeService.getTubeById(tubeId).subscribe({
                next: (tube: TubeInformation | null) => {
                    if (tube) {
                        // store instance
                        this.tube = tube;
                        // set default tab based on files
                        this.setDefaultTab(tube);
                        // track tube view event
                        this.analyticsService.logTubeView(tube.id || tubeId);
                        // update view after async load
                        this.cdr.markForCheck();
                    }
                    else {
                        console.error('Tube not found');
                        this.toastService.error('Tube not found');
                        this.router.navigate(['/tube']);
                    }
                },
                error: (error: unknown) => {
                    console.error('Error loading tube:', error);
                    this.toastService.error('Error loading tube');
                    this.router.navigate(['/tube']);
                }
            });
        }
        else {
            console.error('No tube ID provided');
            this.router.navigate(['/tube']);
        }
    }

    private setDefaultTab(tube: TubeInformation) {
        // default to 'plot' if there are files, otherwise 'upload'
        this.activeTab = tube.files && tube.files.length > 0 ? 'plot' : 'upload';
    }

    saveTube() {
        if (!this.tube) {
            return;
        }

        // check if user is authenticated
        if (!this.authService.isAuthenticated()) {
            this.toastService.error('You must be signed in to save tubes.');
            return;
        }

        // validate required fields
        if (!this.tube.name || this.tube.name.trim() === '') {
            this.toastService.error('Tube name is required.');
            return;
        }

        // check ownership when updating an existing tube
        if (!this.isNewTube && !this.firebaseTubeService.isOwner(this.tube)) {
            this.toastService.error('You can only update tubes that you created.');
            return;
        }

        // read the optional datasheet url
        const rawDatasheetUrl = this.tube.datasheetUrl?.trim();
        // validate the datasheet url scheme
        const safeDatasheetUrl = getSafeDatasheetUrl(rawDatasheetUrl);
        // reject unsafe or malformed datasheet urls
        if (rawDatasheetUrl && !safeDatasheetUrl) {
            // notify user
            this.toastService.error(DATASHEET_URL_ERROR_MESSAGE);
            return;
        }
        // store the trimmed url and treat blank values as empty
        if (this.tube.datasheetUrl !== undefined)
            this.tube.datasheetUrl = safeDatasheetUrl ?? '';

        // validate the complete tube payload before saving
        const validationError = validateTubeForSave(this.tube);
        // stop when the tube payload is invalid
        if (validationError) {
            this.toastService.error(validationError);
            return;
        }

        try {
            if (this.isNewTube) {
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                const { id, ...tubeData } = this.tube;
                this.firebaseTubeService.saveTube(tubeData).subscribe({
                    next: (savedTube: TubeInformation) => {
                        this.tube = savedTube;
                        this.isNewTube = false;
                        this.toastService.success(`Tube "${savedTube.name}" created successfully!`);
                        // track tube save event (new tube)
                        this.analyticsService.logTubeSave(savedTube.id || '', false);
                        // navigate to edit mode after saving new tube
                        this.router.navigate(['/tube', savedTube.id]);
                        // update view after async save
                        this.cdr.markForCheck();
                    },
                    error: (error: unknown) => {
                        console.error('Error saving tube:', error);
                        this.toastService.error('Error saving tube. Please try again.');
                    }
                });
            }
            else {
                // update existing tube
                this.firebaseTubeService.updateTube(this.tube).subscribe({
                    next: (savedTube: TubeInformation) => {
                        this.tube = savedTube;
                        this.toastService.success(`Tube "${savedTube.name}" updated successfully!`);
                        // track tube save event (update)
                        this.analyticsService.logTubeSave(savedTube.id || '', true);
                        // update view after async update
                        this.cdr.markForCheck();
                    },
                    error: (error: unknown) => {
                        console.error('Error updating tube:', error);
                        this.toastService.error('Error updating tube. Please try again.');
                    }
                });
            }
        }
        catch (error) {
            // handle synchronous errors thrown by the service (auth/ownership checks)
            console.error('Error saving tube:', error);
            this.toastService.error('Error saving tube. Please try again.');
        }
    }

    deleteTube() {
        if (!this.tube || !this.tube.id) {
            return;
        }

        // check if user is authenticated and is the owner
        if (!this.authService.isAuthenticated()) {
            this.toastService.error('You must be signed in to delete tubes.');
            return;
        }

        if (!this.firebaseTubeService.isOwner(this.tube)) {
            this.toastService.error('You can only delete tubes that you created.');
            return;
        }

        this.toastService.confirm(
            `Are you sure you want to delete "${this.tube.name}"? This action cannot be undone.`,
            () => {
                this.firebaseTubeService.deleteTube(this.tube!).subscribe({
                    next: (success: boolean) => {
                        if (success) {
                            this.toastService.success(`Tube "${this.tube!.name}" deleted successfully!`);
                            this.router.navigate(['/tube']);
                        }
                    },
                    error: (error: unknown) => {
                        console.error('Error deleting tube:', error);
                        this.toastService.error('Error deleting tube. Please try again.');
                    }
                });
            },
            undefined,
            'Delete Tube'
        );
    }

    resetForm() {
        if (this.isNewTube) {
            this.tube = this.createNewTube();
        }
        else {
            // reload original tube data
            this.loadTube(this.tubeId);
        }
    }

    isFormValid(): boolean {
        return !!(this.tube?.name && this.tube?.type);
    }

    getTypeBadgeClass(type: string): string {
        switch (type) {
            case 'Triode':
                return 'bg-success';
            case 'Pentode':
                return 'bg-info';
            case 'Tetrode':
                return 'bg-warning text-dark';
            default:
                return 'bg-secondary';
        }
    }

    formatDate(dateString: string): string {
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    }

    /**
     * Check if current user can save this tube
     */
    canSave(): boolean {
        // check user is authenticated and tube is available
        if (!this.authService.isAuthenticated() || !this.tube)
            return false;
        // new tubes can be created by any authenticated user
        if (this.isNewTube)
            return true;
        // existing tubes can only be updated by their owner
        return this.firebaseTubeService.isOwner(this.tube);
    }

    /**
     * Check if current user can delete this tube
     */
    canDelete(): boolean {
        if (!this.authService.isAuthenticated() || !this.tube || this.isNewTube) {
            return false;
        }
        return this.firebaseTubeService.isOwner(this.tube);
    }

    duplicateTube() {
        if (!this.tube) {
            return;
        }

        // todo: implement duplicate functionality with Firebase
        this.toastService.info('Duplicate functionality will be implemented in future updates.');
    }

    exportTube() {
        if (this.tube) {
            const dataStr = JSON.stringify(this.tube, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${this.tube.name || 'tube'}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            this.toastService.success(`Tube "${this.tube.name}" exported successfully!`, 'Export Complete');
        }
    }

    // check if the current user can import a tube json backup
    canImportJson(): boolean {
        // require an authenticated user
        return this.authService.isAuthenticated();
    }

    onJsonFileSelected(event: Event) {
        // read the selected json file
        const target = event.target as HTMLInputElement;
        // keep the first selected file
        const file = target.files?.[0];
        // clear the input so the same file can be selected again
        target.value = '';
        // stop when no file was selected
        if (!file)
            return;
        // import the selected file as a new tube
        void this.importTubeJson(file);
    }

    async importTubeJson(file: File) {
        // require an authenticated user and uid
        const currentUser = this.authService.getCurrentUser();
        // stop when sign-in is missing
        if (!this.authService.isAuthenticated() || !currentUser) {
            this.toastService.error('You must be signed in to import tubes.');
            return;
        }
        // mark the import as running
        this.isImportingTube = true;
        this.cdr.markForCheck();
        let content = '';
        try {
            // read the selected file as text
            content = await file.text();
        }
        catch (error) {
            // log and report read failures
            console.error('Error reading JSON file:', error);
            // clear the running import state
            this.isImportingTube = false;
            this.cdr.markForCheck();
            // notify the user
            this.toastService.error('Unable to read the selected JSON file.');
            return;
        }
        // parse, sanitize, and validate the imported tube
        const result = parseImportedTube(content, currentUser.uid);
        // stop when the imported json is invalid
        if (!result.tube) {
            // clear the running import state
            this.isImportingTube = false;
            this.cdr.markForCheck();
            // notify the user with the validation message
            this.toastService.error(result.error ?? 'Invalid tube JSON.', 'Import Failed');
            return;
        }
        try {
            // create a new tube from the sanitized payload
            this.firebaseTubeService.saveTube(result.tube).subscribe({
                next: (savedTube: TubeInformation) => {
                    // adopt the saved tube so route reuse shows it
                    this.tube = savedTube;
                    this.tubeId = savedTube.id;
                    this.isNewTube = false;
                    this.selectedFileForPlot = null;
                    this.setDefaultTab(savedTube);
                    // end the running import state
                    this.isImportingTube = false;
                    // notify the user and navigate to the new tube
                    this.toastService.success(`Tube "${savedTube.name}" imported successfully!`, 'Import Complete');
                    // track the json import event
                    this.analyticsService.logTubeUpload('.json', savedTube.type);
                    this.router.navigate(['/tube', savedTube.id]);
                    // refresh the view after async save
                    this.cdr.markForCheck();
                },
                error: (error: unknown) => {
                    // log and report save failures
                    console.error('Error importing tube:', error);
                    // clear the running import state
                    this.isImportingTube = false;
                    this.cdr.markForCheck();
                    // notify the user
                    this.toastService.error('Error importing tube. Please try again.');
                }
            });
        }
        catch (error) {
            // handle synchronous errors thrown by the save service
            console.error('Error importing tube:', error);
            // clear the running import state
            this.isImportingTube = false;
            this.cdr.markForCheck();
            // notify the user
            this.toastService.error('Error importing tube. Please try again.');
        }
    }

    onFileSelected(event: Event) {
        const target = event.target as HTMLInputElement;
        const files = target.files;

        if (files && files.length > 0) {
            this.uploadFiles(Array.from(files));
        }
    }

    triggerFileUpload() {
        if (this.fileInput) {
            this.fileInput.nativeElement.click();
        }
    }

    async uploadFiles(files: File[]) {
        if (!this.tube) {
            return;
        }

        this.uploadProgress = 10;
        this.cdr.markForCheck();
        const totalFiles = files.length;
        let processedFiles = 0;

        for (const file of files) {
            try {
                await this.processFile(file);
                processedFiles++;
                this.uploadProgress = 10 + (processedFiles / totalFiles) * 80;
                this.cdr.markForCheck();
            }
            catch (error) {
                console.error(`Error processing file ${file.name}:`, error);
                // surface the parser message when available
                const message = error instanceof Error ? error.message : 'Please check the file format.';
                // show the specific file error
                this.toastService.error(`Error processing file "${file.name}": ${message}`);
            }
        }

        this.uploadProgress = 100;
        this.cdr.markForCheck();
        // show success only when at least one file was processed
        if (processedFiles > 0)
            this.toastService.success(`Successfully processed ${processedFiles} of ${totalFiles} files.`);

        // track file upload event
        if (processedFiles > 0) {
            const fileExtension = files[0].name.split('.').pop() || 'unknown';
            this.analyticsService.logTubeUpload(`.${fileExtension}`, this.tube.type);
        }

        // reset progress after a short delay
        setTimeout(() => {
            this.uploadProgress = 0;
            // clear the file input
            if (this.fileInput) {
                this.fileInput.nativeElement.value = '';
            }
            this.cdr.markForCheck();
        }, 1000);
    }

    private async processFile(file: File): Promise<void> {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.onload = (e) => {
                try {
                    const content = e.target?.result as string;
                    const result = parseUtdFile(file.name, content);

                    if (result.file && this.tube) {
                        this.tube.files.push(result.file);
                        resolve();
                    }
                    else if (result.error) {
                        reject(new Error(result.error.message));
                    }
                    else {
                        reject(new Error('Unable to parse file'));
                    }
                }
                catch (error) {
                    reject(error);
                }
            };

            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsText(file);
        });
    }

    async importFromSerial() {
        if (!this.tube) {
            return;
        }

        try {
            // only request port if not already connected
            if (!this.isSerialConnected) {
                this.isSerialImporting = true;
                this.serialImportProgress = 'Requesting serial port access...';

                // request port from user (using required 9600-8-N-1 configuration)
                await this.uTracerService.connect();

                this.serialImportProgress = 'Connected to uTracer';
                this.toastService.success('Connected to uTracer');
                this.isSerialConnected = true;
            }

            // show the uTracer modal for import
            this.showUTracerModal = true;
        }
        catch (error) {
            console.error('Serial port connection error:', error);

            // check if user cancelled the port selection
            const errorMessage = error instanceof Error ? error.message : String(error);
            const isUserCancellation = errorMessage.includes('No port selected') || errorMessage.includes('NotFoundError');

            if (!isUserCancellation) {
                this.toastService.error(`Failed to connect to serial port: ${errorMessage}`);
            }
        }
        finally {
            this.isSerialImporting = false;
            this.serialImportProgress = '';
            this.cdr.markForCheck();
        }
    }

    onUTracerFileImported(file: TubeFile) {
        if (this.tube) {
            this.tube.files.push(file);
            this.toastService.success(`Successfully imported file "${file.name}" from uTracer.`);

            // track file import event
            this.analyticsService.logTubeUpload('.utd', this.tube.type);
        }
    }

    onUTracerClosed() {
        this.showUTracerModal = false;
    }

    async disconnectSerial() {
        if (this.uTracerService.isConnected()) {
            try {
                await this.uTracerService.disconnect();
                this.isSerialConnected = false;
                this.toastService.info('Disconnected from uTracer.');
            }
            catch (error) {
                console.error('Error disconnecting from serial port:', error);
                this.toastService.error('Error disconnecting from serial port.');
            }
            finally {
                this.cdr.markForCheck();
            }
        }
    }

    cancelSerialImport() {
        if (this.uTracerService.isConnected()) {
            this.uTracerService.disconnect()
                .then(() => {
                    this.toastService.info('Serial import cancelled.');
                })
                .catch((error: unknown) => {
                    console.error('Error cancelling serial import:', error);
                })
                .finally(() => {
                    this.isSerialImporting = false;
                    this.serialImportProgress = '';
                    this.cdr.markForCheck();
                });
        }
    }

    removeFile(index: number) {
        if (this.tube && index >= 0 && index < this.tube.files.length) {
            const fileName = this.tube.files[index].name;
            this.toastService.confirm(
                `Are you sure you want to remove "${fileName}"?`,
                () => {
                    this.tube!.files.splice(index, 1);
                    this.toastService.success(`File "${fileName}" removed successfully.`);
                    this.cdr.markForCheck();
                },
                undefined,
                'Remove File'
            );
        }
    }

    viewFileData(file: TubeFile) {
        const egOffsetText = file.egOffset !== 0 ? `\nGrid Offset: ${file.egOffset}V` : '';
        this.toastService.info(`File: ${file.name}\nType: ${file.measurementTypeLabel}\nSeries: ${file.series.length}\nTotal Points: ${this.getTotalPointsCount(file)}${egOffsetText}`, 'File Information');
    }

    getTotalPointsCount(file: TubeFile): number {
        return file.series.reduce((total: number, series: Series) => total + series.points.length, 0);
    }

    // plot file method
    plotFile(file: TubeFile) {
        if (file.measurementType === 'UNKNOWN') {
            this.toastService.warning('Cannot plot file: measurement type could not be determined. Please check the file format.', 'Unknown File Type');
            return;
        }

        this.selectedFileForPlot = file;
        this.setActiveTab('plot');
        // track plot generation event
        this.analyticsService.logPlotGeneration(file.measurementTypeLabel || 'unknown', this.tube?.type || 'unknown');
    }

    // file selection for plotting
    selectFileForPlot(file: TubeFile) {
        if (file.measurementType === 'UNKNOWN') {
            this.toastService.warning('Cannot plot file: measurement type could not be determined. Please check the file format.', 'Unknown File Type');
            return;
        }
        this.selectedFileForPlot = file;
    }

    clearSelectedFile() {
        this.selectedFileForPlot = null;
    }

    onModelParametersChanged(tube: TubeInformation) {
        // adopt immutable model parameter updates so child views refresh
        this.tube = tube;
        this.cdr.markForCheck();
    }

    calculateTriodeModelParameters() {
        // check files are available
        if (!this.tube || !this.tube.files || this.tube.files.length === 0)
            return;

        this.isCalculatingTriodeParameters = true;

        // track parameter calculation start
        this.analyticsService.logParameterCalculation('norman-koren-triode', 'triode');

        try {
            // create a web worker for calculation
            const worker = new Worker(new URL('../workers/optimize-norman-koren-triode-model-parameters.worker.ts', import.meta.url), { type: 'module' });

            worker.postMessage({
                files: this.tube.files,
                // default to 1000W if not specified
                maximumPlateDissipation: this.tube.maximumPlateDissipation || 1000,
                // use Powell by default (0 = Levenberg-Marquardt, 1 = Powell)
                algorithm: 1,
                trace: undefined
            });

            worker.onmessage = (e) => {
                // data
                const result = e.data;
                // handle different message types from worker
                if (result.type === 'succeeded') {
                    // extract parameters from the worker result
                    const params = result.parameters;
                    if (params) {
                        this.tube = {
                            ...this.tube!,
                            triodeModelParameters: {
                                mu: params.mu || 0,
                                ex: params.ex || 0,
                                kg1: params.kg1 || 0,
                                kp: params.kp || 0,
                                kvb: params.kvb || 0,
                                calculatedOn: new Date().toISOString(),
                                rmse: params.rmse || Number.MAX_VALUE,
                            }
                        };
                        // update flag
                        this.isCalculatingTriodeParameters = false;
                        this.cdr.markForCheck();
                        // notify user
                        this.toastService.success('SPICE model parameters calculated successfully!', 'Calculation Complete');
                    }
                    else {
                        // update flag
                        this.isCalculatingTriodeParameters = false;
                        this.cdr.markForCheck();
                        // notify user
                        this.toastService.error('Failed to calculate SPICE model parameters. Invalid result.', 'Calculation Failed');
                    }
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'failed') {
                    // update flag
                    this.isCalculatingTriodeParameters = false;
                    this.cdr.markForCheck();
                    // notify user
                    this.toastService.error('Failed to calculate SPICE model parameters. Please check your measurement data.', 'Calculation Failed');
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'notification' || result.type === 'log') {
                    // log message
                    this.logger.debug(`${result.type}: ${result.text}`);
                }
            };

            worker.onerror = (error) => {
                // log error
                console.error('Worker error:', error);
                // update flag
                this.isCalculatingTriodeParameters = false;
                this.cdr.markForCheck();
                // notify user
                this.toastService.error('An error occurred while calculating SPICE model parameters.', 'Calculation Error');
                // end worker
                worker.terminate();
            };
        }
        catch (error) {
            // log error
            console.error('Error creating worker:', error);
            // notify user
            this.toastService.error('Failed to initialize calculation worker.', 'Worker Error');
            // update flag
            this.isCalculatingTriodeParameters = false;
            this.cdr.markForCheck();
        }
    }

    calculatePentodeModelParameters() {
        // check files are available
        if (!this.tube || this.tube.type === 'Triode' || !this.tube.files || this.tube.files.length === 0)
            return;

        this.isCalculatingPentodeParameters = true;

        // track parameter calculation start
        this.analyticsService.logParameterCalculation('norman-koren-pentode', this.tube.type);

        try {
            // create a web worker for pentode calculation
            const worker = new Worker(new URL('../workers/optimize-norman-koren-new-pentode-model-parameters.worker.ts', import.meta.url), { type: 'module' });

            worker.postMessage({
                files: this.tube.files,
                // default to 1000W if not specified
                maximumPlateDissipation: this.tube.maximumPlateDissipation || 1000,
                // use Powell by default (0 = Levenberg-Marquardt, 1 = Powell)
                algorithm: 1,
                trace: undefined
            });

            worker.onmessage = (e) => {
                // data
                const result = e.data;
                // handle different message types from worker
                if (result.type === 'succeeded') {
                    // extract parameters from the worker result
                    const params = result.parameters;
                    if (params) {
                        this.tube = {
                            ...this.tube!,
                            pentodeModelParameters: {
                                mu: params.mu || 0,
                                ex: params.ex || 0,
                                kg1: params.kg1 || 0,
                                kg2: params.kg2 || 0,
                                kp: params.kp || 0,
                                kvb: params.kvb || 0,
                                calculatedOn: new Date().toISOString(),
                                rmse: params.rmse || Number.MAX_VALUE,
                            }
                        };
                        // update flag
                        this.isCalculatingPentodeParameters = false;
                        this.cdr.markForCheck();
                        // notify user
                        this.toastService.success('SPICE model parameters calculated successfully!', 'Calculation Complete');
                    }
                    else {
                        // update flag
                        this.isCalculatingPentodeParameters = false;
                        this.cdr.markForCheck();
                        // notify user
                        this.toastService.error('Failed to calculate SPICE model parameters. Invalid result.', 'Calculation Failed');
                    }
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'failed') {
                    // update flag
                    this.isCalculatingPentodeParameters = false;
                    this.cdr.markForCheck();
                    // notify user
                    this.toastService.error('Failed to calculate SPICE model parameters. Please check your measurement data.', 'Calculation Failed');
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'notification' || result.type === 'log') {
                    // log message
                    this.logger.debug(`${result.type}: ${result.text}`);
                }
            };

            worker.onerror = (error) => {
                // log error
                console.error('Worker error:', error);
                // update flag
                this.isCalculatingPentodeParameters = false;
                this.cdr.markForCheck();
                // notify user
                this.toastService.error('An error occurred while calculating SPICE model parameters.', 'Calculation Error');
                // end worker
                worker.terminate();
            };

        }
        catch (error) {
            // log error
            console.error('Error creating worker:', error);
            // notify user
            this.toastService.error('Failed to initialize calculation worker.', 'Worker Error');
            // update flag
            this.isCalculatingPentodeParameters = false;
            this.cdr.markForCheck();
        }
    }

    calculateDerkModelParameters() {
        // check files are available
        if (!this.tube || this.tube.type === 'Triode' || !this.tube.files || this.tube.files.length === 0)
            return;

        this.isCalculatingDerkParameters = true;

        // track parameter calculation start
        this.analyticsService.logParameterCalculation('derk-pentode', this.tube.type);

        try {
            // create a web worker for Derk model calculation
            const worker = new Worker(new URL('../workers/optimize-derk-model-parameters.worker.ts', import.meta.url), { type: 'module' });

            worker.postMessage({
                files: this.tube.files,
                // default to 1000W if not specified
                maximumPlateDissipation: this.tube.maximumPlateDissipation || 1000,
                // use the actual checkbox value
                secondaryEmission: this.tube.derkModelParameters?.secondaryEmission || false,
                // use Powell by default (0 = Levenberg-Marquardt, 1 = Powell)
                algorithm: 1,
                trace: undefined
            });

            worker.onmessage = (e) => {
                // data
                const result = e.data;
                // handle different message types from worker
                if (result.type === 'succeeded') {
                    // extract parameters from the worker result
                    const params = result.parameters;
                    if (params) {
                        // update model
                        this.tube = {
                            ...this.tube!,
                            derkModelParameters: {
                                mu: params.mu || 0,
                                ex: params.ex || 0,
                                kg1: params.kg1 || 0,
                                kg2: params.kg2 || 0,
                                kp: params.kp || 0,
                                kvb: params.kvb || 0,
                                a: params.a || 0,
                                alphaS: params.alphaS || 0,
                                beta: params.beta || 0,
                                secondaryEmission: params.secondaryEmission || false,
                                s: params.s || 0,
                                alphaP: params.alphaP || 0,
                                lambda: params.lambda || 0,
                                v: params.v || 0,
                                w: params.w || 0,
                                calculatedOn: new Date().toISOString(),
                                rmse: params.rmse || Number.MAX_VALUE,
                            }
                        };
                        // notify user
                        this.toastService.success('Derk model parameters calculated successfully!', 'Calculation Complete');
                    }
                    else {
                        // notify user
                        this.toastService.error('Failed to calculate Derk model parameters. Invalid result.', 'Calculation Failed');
                    }
                    // update flag
                    this.isCalculatingDerkParameters = false;
                    this.cdr.markForCheck();
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'failed') {
                    // update flag
                    this.isCalculatingDerkParameters = false;
                    this.cdr.markForCheck();
                    // notify user
                    this.toastService.error('Failed to calculate Derk model parameters. Please check your measurement data.', 'Calculation Failed');
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'notification' || result.type === 'log') {
                    // log message
                    this.logger.debug(`${result.type}: ${result.text}`);
                }
            };

            worker.onerror = (error) => {
                // log error
                console.error('Derk model worker error:', error);
                // update flag
                this.isCalculatingDerkParameters = false;
                this.cdr.markForCheck();
                // notify user
                this.toastService.error('An error occurred while calculating Derk model parameters.', 'Calculation Error');
                // end worker
                worker.terminate();
            };

        }
        catch (error) {
            // log error
            console.error('Error creating Derk model worker:', error);
            // notify user
            this.toastService.error('Failed to initialize Derk model calculation worker.', 'Worker Error');
            // update flag
            this.isCalculatingDerkParameters = false;
            this.cdr.markForCheck();
        }
    }

    calculateDerkEModelParameters() {
        // check files are available
        if (!this.tube || this.tube.type === 'Triode' || !this.tube.files || this.tube.files.length === 0)
            return;

        this.isCalculatingDerkEParameters = true;

        // track parameter calculation start
        this.analyticsService.logParameterCalculation('derke-pentode', this.tube.type);

        try {
            // create a web worker for Derk model calculation
            const worker = new Worker(new URL('../workers/optimize-derke-model-parameters.worker.ts', import.meta.url), { type: 'module' });

            worker.postMessage({
                files: this.tube.files,
                // default to 1000W if not specified
                maximumPlateDissipation: this.tube.maximumPlateDissipation || 1000,
                // use the actual checkbox value
                secondaryEmission: this.tube.derkEModelParameters?.secondaryEmission || false,
                // use Powell by default (0 = Levenberg-Marquardt, 1 = Powell)
                algorithm: 1,
                trace: undefined
            });

            worker.onmessage = (e) => {
                // data
                const result = e.data;
                // handle different message types from worker
                if (result.type === 'succeeded') {
                    // extract parameters from the worker result
                    const params = result.parameters;
                    if (params) {
                        // update model
                        this.tube = {
                            ...this.tube!,
                            derkEModelParameters: {
                                mu: params.mu || 0,
                                ex: params.ex || 0,
                                kg1: params.kg1 || 0,
                                kg2: params.kg2 || 0,
                                kp: params.kp || 0,
                                kvb: params.kvb || 0,
                                a: params.a || 0,
                                alphaS: params.alphaS || 0,
                                beta: params.beta || 0,
                                secondaryEmission: params.secondaryEmission || false,
                                s: params.s || 0,
                                alphaP: params.alphaP || 0,
                                lambda: params.lambda || 0,
                                v: params.v || 0,
                                w: params.w || 0,
                                calculatedOn: new Date().toISOString(),
                                rmse: params.rmse || Number.MAX_VALUE,
                            }
                        };
                        // notify user
                        this.toastService.success('Derk model parameters calculated successfully!', 'Calculation Complete');
                    }
                    else {
                        // notify user
                        this.toastService.error('Failed to calculate Derk model parameters. Invalid result.', 'Calculation Failed');
                    }
                    // update flag
                    this.isCalculatingDerkEParameters = false;
                    this.cdr.markForCheck();
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'failed') {
                    // update flag
                    this.isCalculatingDerkEParameters = false;
                    this.cdr.markForCheck();
                    // notify user
                    this.toastService.error('Failed to calculate Derk model parameters. Please check your measurement data.', 'Calculation Failed');
                    // end worker
                    worker.terminate();
                }
                else if (result.type === 'notification' || result.type === 'log') {
                    // log message
                    this.logger.debug(`${result.type}: ${result.text}`);
                }
            };

            worker.onerror = (error) => {
                // log error
                console.error('Derk model worker error:', error);
                // update flag
                this.isCalculatingDerkEParameters = false;
                this.cdr.markForCheck();
                // notify user
                this.toastService.error('An error occurred while calculating Derk model parameters.', 'Calculation Error');
                // end worker
                worker.terminate();
            };

        }
        catch (error) {
            // log error
            console.error('Error creating Derk model worker:', error);
            // notify user
            this.toastService.error('Failed to initialize Derk model calculation worker.', 'Worker Error');
            // update flag
            this.isCalculatingDerkEParameters = false;
            this.cdr.markForCheck();
        }
    }

    // tab management methods
    setActiveTab(tab: string) {
        this.activeTab = tab;
    }

    isTabActive(tab: string): boolean {
        return this.activeTab === tab;
    }

    // electrical Specifications collapse toggle
    toggleElectricalSpecs() {
        this.isElectricalSpecsExpanded = !this.isElectricalSpecsExpanded;
    }

    // open datasheet url in new tab
    openDatasheetUrl() {
        // read the optional datasheet url
        const datasheetUrl = this.tube?.datasheetUrl?.trim();
        // do nothing when no url is configured
        if (!datasheetUrl)
            return;
        // validate the datasheet url scheme
        const safeDatasheetUrl = getSafeDatasheetUrl(datasheetUrl);
        // reject unsafe or malformed datasheet urls
        if (!safeDatasheetUrl) {
            // notify user
            this.toastService.error(DATASHEET_URL_ERROR_MESSAGE);
            return;
        }
        // open in a new tab without opener or referrer access
        window.open(safeDatasheetUrl, '_blank', 'noopener,noreferrer');
    }
}

import {
    Component,
    EventEmitter,
    Input,
    Output,
    inject
} from '@angular/core';
import { ModelService } from '../services/model.service';
import { TubeInformation } from './tube-information';

@Component({
    selector: 'app-derk-pentode-model-parameters',
    templateUrl: './derk-pentode-model-parameters.component.html',
    styleUrl: './derk-pentode-model-parameters.component.scss',
    imports: [],
})
export class DerkPentodeModelParametersComponent {

    @Input() tube: TubeInformation | undefined = undefined;
    @Input() isCalculating = false;
    @Input() canCalculate = true;
    @Output() calculateRequested = new EventEmitter<void>();
    @Output() parametersChanged = new EventEmitter<TubeInformation>();
    private modelService = inject(ModelService);

    get spiceModel(): string {
        return `${this.modelService.getDerkModel(this.tube).model}\n\n${this.modelService.getDerkModelDefinition(this.tube?.derkModelParameters?.secondaryEmission || false)}`;
    }

    // get secondary emission checkbox value
    get secondaryEmission(): boolean {
        return this.tube?.derkModelParameters?.secondaryEmission || false;
    }

    set secondaryEmission(value: boolean) {
        if (this.tube) {
            this.tube = {
                ...this.tube,
                derkModelParameters: {
                    ...this.tube.derkModelParameters,
                    secondaryEmission: value
                }
            };
        }
    }

    // handle checkbox change event
    onSecondaryEmissionChange(event: Event): void {
        const checkbox = event.target as HTMLInputElement;
        if (this.tube) {
            // clone and invalidate calculated parameters because the input changed
            const updatedTube = {
                ...this.tube,
                derkModelParameters: {
                    ...this.tube.derkModelParameters,
                    secondaryEmission: checkbox.checked,
                    calculatedOn: undefined
                }
            };
            this.tube = updatedTube;
            this.parametersChanged.emit(updatedTube);
        }
    }

    // trigger calculation request to parent component
    calculateSpiceModelParameters() {
        this.calculateRequested.emit();
    }

    // reset model parameters
    resetParameters() {
        if (this.tube) {
            // clone before deleting so parent and sibling views receive a new reference
            const updatedTube = { ...this.tube };
            delete updatedTube.derkModelParameters;
            this.tube = updatedTube;
            this.parametersChanged.emit(updatedTube);
        }
    }
}

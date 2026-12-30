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
    selector: 'app-derke-pentode-model-parameters',
    templateUrl: './derke-pentode-model-parameters.component.html',
    styleUrl: './derke-pentode-model-parameters.component.scss',
    imports: [],
})
export class DerkEPentodeModelParametersComponent {

    @Input() tube: TubeInformation | undefined = undefined;
    @Input() isCalculating = false;
    @Input() canCalculate = true;
    @Output() calculateRequested = new EventEmitter<void>();
    @Output() parametersChanged = new EventEmitter<TubeInformation>();
    private modelService = inject(ModelService);

    get spiceModel(): string {
        return `${this.modelService.getDerkEModel(this.tube).model}\n\n${this.modelService.getDerkEModelDefinition(this.tube?.derkEModelParameters?.secondaryEmission || false)}`;
    }

    // get secondary emission checkbox value
    get secondaryEmission(): boolean {
        return this.tube?.derkEModelParameters?.secondaryEmission || false;
    }

    set secondaryEmission(value: boolean) {
        if (this.tube) {
            this.tube = {
                ...this.tube,
                derkEModelParameters: {
                    ...this.tube.derkEModelParameters,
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
                derkEModelParameters: {
                    ...this.tube.derkEModelParameters,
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
            delete updatedTube.derkEModelParameters;
            this.tube = updatedTube;
            this.parametersChanged.emit(updatedTube);
        }
    }
}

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
    selector: 'app-norman-koren-triode-model-parameters',
    templateUrl: './norman-koren-triode-model-parameters.component.html',
    styleUrl: './norman-koren-triode-model-parameters.component.scss',
    imports: [],
})
export class NormanKorenTriodeModelParametersComponent {

    @Input() tube: TubeInformation | undefined = undefined;
    @Input() isCalculating = false;
    @Input() canCalculate = true;
    @Output() calculateRequested = new EventEmitter<void>();
    @Output() parametersChanged = new EventEmitter<TubeInformation>();
    private modelService = inject(ModelService);

    get spiceModel(): string {
        return `${this.modelService.getTriodeModel(this.tube).model}\n\n${this.modelService.getTriodeModelDefinition()}`;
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
            delete updatedTube.triodeModelParameters;
            this.tube = updatedTube;
            this.parametersChanged.emit(updatedTube);
        }
    }
}

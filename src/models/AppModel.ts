import { Model } from '@refinio/one.models/lib/models/Model.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import { StudyParticipantRoleModel } from './roles/StudyParticipantRoleModel';
import type { Auth } from '@refinio/one.core/lib/auth';
import { Instance } from '@refinio/one.core/lib/recipes';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { EventEmitter } from '@refinio/one.core/lib/events';

export class AppModel extends Model {
    public questionnaireModel: QuestionnaireModel;
    public studyParticipant: StudyParticipantRoleModel;
    public instance: Instance;
    public leuteModel: LeuteModel;

    constructor(serverUrl: string, _unused: undefined, auth: Auth) {
        super();
        // Initialize base model properties
        this.instance = new Instance(serverUrl, auth);
        this.leuteModel = new LeuteModel(this.instance);
        
        // Initialize app-specific models
        this.questionnaireModel = new QuestionnaireModel(this);
        this.studyParticipant = new StudyParticipantRoleModel(this.instance, this.leuteModel);
    }

    async init(): Promise<void> {
        try {
            await this.instance.init();
            await this.leuteModel.init();
            await this.questionnaireModel.init();
            await this.studyParticipant.init();
            this.state.triggerEvent('init');
            this.onUpdated.emit();
        } catch (error) {
            throw error;
        }
    }

    async shutdown(): Promise<void> {
        try {
            await this.questionnaireModel.shutdown();
            await this.studyParticipant.shutdown();
            await this.leuteModel.shutdown();
            await this.instance.shutdown();
            this.state.triggerEvent('shutdown');
            this.onUpdated.emit();
        } catch (error) {
            throw error;
        }
    }
} 
/**
 * Type declarations for one.core object interfaces
 * Following the pattern from one.models to properly integrate with one.core types
 */

declare module '@OneObjectInterfaces' {
    export interface OneCertificateInterfaces {
        RoleCertificate: import('./app/utils/RoleCertificate').RoleCertificate;
    }

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {
        QuestionnaireData: import('./recipes/QuestionnaireTypes').QuestionnaireData;
        QuestionnaireResponseData: import('./recipes/QuestionnaireTypes').QuestionnaireResponseData;
        QuestionnaireStatusData: import('./recipes/QuestionnaireTypes').QuestionnaireStatusData;
        StudyStructure: import('./model/study/core/types').StudyStructure;
    }

    export interface OneIdObjectInterfaces {}

    export interface OneVersionedObjectInterfaces {
        VisitTaskData: import('./app/recipes/study/recipes').VisitTaskData;
        CategoryData: import('./app/recipes/study/recipes').CategoryData;
        TasksDoneData: import('./app/recipes/study/recipes').TasksDoneData;
        NextTaskData: import('./app/recipes/study/recipes').NextTaskData;
    }
} 
import type { OneObjectTypes } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';

export type StudyStructure = {
    id: string;
    options: {
        type: string;
    };
};

export type VisitTaskData = {
    isDone: boolean;
    doneDate: Date | undefined;
    id: string | SHA256IdHash | undefined;
};

export type CategoryData = Record<string, VisitTaskData>;

export type VisitData<CategoryType extends string> = {
    tasks: Record<CategoryType, CategoryData>;
    totalTasks: number;
    tasksCompleted: number;
    startDate: Date | undefined;
    endDate: Date | undefined;
};

export type StudyProperties<VisitNamesType extends string, CategoriesType extends string> = Record<
    VisitNamesType,
    VisitData<CategoriesType>
>;

export type TasksDoneData = {
    taskName: string;
    category: string;
    visit: string;
    doneDate: Date;
    id: string | SHA256IdHash | undefined;
};

export type NextTaskData = {
    category: string;
    taskNames: string[];
    date: Date;
};

export type TasKCompletedData<VisitNamesType extends string, CategoriesType extends string> = {
    visitName: VisitNamesType;
    taskName: string;
    category: CategoriesType;
    object: ObjectData<OneObjectTypes>;
}; 
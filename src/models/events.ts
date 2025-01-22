export class TypedEvent<T> {
    private listeners: ((data: T) => void | Promise<void>)[] = [];

    public listen(listener: (data: T) => void | Promise<void>): void {
        this.listeners.push(listener);
    }

    public async emit(data: T): Promise<void> {
        for (const listener of this.listeners) {
            await listener(data);
        }
    }

    public remove(listener: (data: T) => void | Promise<void>): void {
        const index = this.listeners.indexOf(listener);
        if (index !== -1) {
            this.listeners.splice(index, 1);
        }
    }

    public clear(): void {
        this.listeners = [];
    }
}

export default {
    TypedEvent
};
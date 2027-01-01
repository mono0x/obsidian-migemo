export class Component {
	private readonly cleanups: (() => void)[] = [];

	register(cleanup: () => void): void {
		this.cleanups.push(cleanup);
	}

	registerDomEvent(target: EventTarget, type: string, handler: EventListener): void {
		target.addEventListener(type, handler);
		this.register(() => target.removeEventListener(type, handler));
	}

	unload(): void {
		for (const cleanup of this.cleanups) cleanup();
	}
}

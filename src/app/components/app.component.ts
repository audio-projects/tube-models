import { Component, HostListener, inject, OnInit, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule, DOCUMENT } from '@angular/common';
import { ToastComponent } from './toast.component';
import { AuthService } from '../services/auth.service';

@Component({
    selector: 'app-root',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastComponent, CommonModule],
    templateUrl: './app.component.html',
    styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
    title = 'tube-models';
    authService = inject(AuthService);
    readonly isUserMenuOpen = signal(false);
    private document = inject(DOCUMENT);

    ngOnInit(): void {
        const baseHref = this.document.querySelector('base')?.getAttribute('href') || '/';
        this.document.documentElement.style.setProperty('--background-image-url', `url('${baseHref}media/background.jpg')`);
    }

    async signIn(): Promise<void> {
        try {
            await this.authService.signInWithGoogle();
        }
        catch (error) {
            console.error('Sign in failed:', error);
        }
    }

    toggleUserMenu(event: Event): void {
        // prevent the document click handler from immediately closing the menu
        event.preventDefault();
        event.stopPropagation();
        // toggle
        this.isUserMenuOpen.set(!this.isUserMenuOpen());
    }

    @HostListener('document:click', ['$event'])
    onDocumentClick(event: Event): void {
        // check menu is open
        if (!this.isUserMenuOpen())
            return;
        // close when the click is outside the user menu
        const target = event.target as Element | null;
        if (!target?.closest?.('.user-menu'))
            this.isUserMenuOpen.set(false);
    }

    @HostListener('document:keydown.escape')
    onEscapeKey(): void {
        // close menu on escape
        this.isUserMenuOpen.set(false);
    }

    async signOut(): Promise<void> {
        // close menu
        this.isUserMenuOpen.set(false);
        try {
            await this.authService.signOut();
        }
        catch (error) {
            console.error('Sign out failed:', error);
        }
    }

    runCalculation() {
        // Check if Web Workers are supported
        if (typeof Worker !== 'undefined') {
            // create a new Web Worker
            const worker = new Worker(new URL('../workers/optimize-norman-koren-triode-model-parameters.worker', import.meta.url));
            // log messages from the worker
            worker.onmessage = ({ data }) => {
                console.log(`page got message: ${data}`);
            };
            // send a message to the worker
            worker.postMessage('hello');
        }
        else {
            // Fallback mechanism if Web Workers are not supported
            console.log('Web Workers are not supported in this environment.');
        }
    }
}

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { AuthService } from '../services/auth.service';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { User } from '@angular/fire/auth';

describe('AppComponent', () => {
    let component: AppComponent;
    let fixture: ComponentFixture<AppComponent>;
    let authService: jasmine.SpyObj<AuthService>;
    let authSubject: BehaviorSubject<User | null>;

    const mockUser: User = {
        uid: 'user123',
        email: 'test@example.com',
        displayName: 'Test User'
    } as User;

    beforeEach(async () => {
        authSubject = new BehaviorSubject<User | null>(null);
        const authServiceSpy = jasmine.createSpyObj('AuthService', [
            'signInWithGoogle',
            'signOut'
        ], {
            user$: authSubject.asObservable()
        });

        await TestBed.configureTestingModule({
            imports: [AppComponent],
            providers: [
                { provide: AuthService, useValue: authServiceSpy },
                provideRouter([])
            ]
        }).compileComponents();

        authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
        fixture = TestBed.createComponent(AppComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        // assert
        expect(component).toBeTruthy();
    });

    it('should have title "tube-models"', () => {
        // assert
        expect(component.title).toBe('tube-models');
    });

    describe('signIn', () => {
        it('should call authService.signInWithGoogle', async () => {
            // arrange
            authService.signInWithGoogle.and.returnValue(Promise.resolve());

            // act
            await component.signIn();

            // assert
            expect(authService.signInWithGoogle).toHaveBeenCalled();
        });

        it('should handle sign in error', async () => {
            // arrange
            const error = new Error('Sign in failed');
            authService.signInWithGoogle.and.returnValue(Promise.reject(error));
            spyOn(console, 'error');

            // act
            await component.signIn();

            // assert
            expect(console.error).toHaveBeenCalledWith('Sign in failed:', error);
        });

        it('should not throw error when sign in fails', async () => {
            // arrange
            authService.signInWithGoogle.and.returnValue(Promise.reject(new Error('Failed')));

            // act & assert
            await expectAsync(component.signIn()).toBeResolved();
        });
    });

    describe('signOut', () => {
        it('should call authService.signOut', async () => {
            // arrange
            authService.signOut.and.returnValue(Promise.resolve());

            // act
            await component.signOut();

            // assert
            expect(authService.signOut).toHaveBeenCalled();
        });

        it('should handle sign out error', async () => {
            // arrange
            const error = new Error('Sign out failed');
            authService.signOut.and.returnValue(Promise.reject(error));
            spyOn(console, 'error');

            // act
            await component.signOut();

            // assert
            expect(console.error).toHaveBeenCalledWith('Sign out failed:', error);
        });

        it('should not throw error when sign out fails', async () => {
            // arrange
            authService.signOut.and.returnValue(Promise.reject(new Error('Failed')));

            // act & assert
            await expectAsync(component.signOut()).toBeResolved();
        });
    });

    describe('runCalculation', () => {
        it('should create worker when Web Workers are supported', () => {
            // arrange
            spyOn(console, 'log');
            const mockWorker = jasmine.createSpyObj('Worker', ['postMessage']);
            spyOn(window, 'Worker').and.returnValue(mockWorker);

            // act
            component.runCalculation();

            // assert
            expect(window.Worker).toHaveBeenCalled();
            expect(mockWorker.postMessage).toHaveBeenCalledWith('hello');
        });

        it('should handle worker messages', () => {
            // arrange
            spyOn(console, 'log');
            const mockWorker = {
                postMessage: jasmine.createSpy('postMessage'),
                onmessage: null as ((event: MessageEvent) => void) | null
            };
            spyOn(window, 'Worker').and.returnValue(mockWorker as unknown as Worker);

            // act
            component.runCalculation();

            // assert
            expect(mockWorker.onmessage).toBeTruthy();

            // act
            if (mockWorker.onmessage) {
                mockWorker.onmessage({ data: 'test message' } as MessageEvent);
            }

            // assert
            expect(console.log).toHaveBeenCalledWith('page got message: test message');
        });

        it('should log fallback message when Web Workers are not supported', () => {
            // arrange
            const originalWorker = (window as Window & { Worker?: unknown }).Worker;
            (window as Window & { Worker?: unknown }).Worker = undefined;
            spyOn(console, 'log');

            // act
            component.runCalculation();

            // assert
            expect(console.log).toHaveBeenCalledWith('Web Workers are not supported in this environment.');

            // cleanup
            (window as Window & { Worker?: unknown }).Worker = originalWorker;
        });

        it('should check for Worker support before creating worker', () => {
            // arrange
            spyOn(console, 'log');
            const mockWorker = jasmine.createSpyObj('Worker', ['postMessage']);
            spyOn(window, 'Worker').and.returnValue(mockWorker);

            // act
            component.runCalculation();

            // assert
            expect(typeof Worker).toBe('function');
            expect(window.Worker).toHaveBeenCalled();
        });
    });

    describe('user menu', () => {
        it('should toggle user menu and prevent the click from bubbling', () => {
            // arrange
            const event = {
                preventDefault: jasmine.createSpy('preventDefault'),
                stopPropagation: jasmine.createSpy('stopPropagation')
            } as unknown as Event;

            // act
            component.toggleUserMenu(event);

            // assert
            expect(component.isUserMenuOpen()).toBe(true);
            expect(event.preventDefault).toHaveBeenCalled();
            expect(event.stopPropagation).toHaveBeenCalled();
        });

        it('should close user menu when clicking outside', () => {
            // arrange
            component.isUserMenuOpen.set(true);
            const target = document.createElement('div');
            const event = { target } as unknown as Event;

            // act
            component.onDocumentClick(event);

            // assert
            expect(component.isUserMenuOpen()).toBe(false);
        });

        it('should keep user menu open when clicking inside', () => {
            // arrange
            component.isUserMenuOpen.set(true);
            const target = document.createElement('div');
            target.className = 'user-menu';
            const event = { target } as unknown as Event;

            // act
            component.onDocumentClick(event);

            // assert
            expect(component.isUserMenuOpen()).toBe(true);
        });

        it('should close user menu on escape', () => {
            // arrange
            component.isUserMenuOpen.set(true);

            // act
            component.onEscapeKey();

            // assert
            expect(component.isUserMenuOpen()).toBe(false);
        });

        it('should close user menu when signing out', async () => {
            // arrange
            component.isUserMenuOpen.set(true);
            authService.signOut.and.returnValue(Promise.resolve());

            // act
            await component.signOut();

            // assert
            expect(component.isUserMenuOpen()).toBe(false);
        });

        it('should render user menu when auth emits a user after initial render', () => {
            // arrange
            expect(fixture.nativeElement.querySelector('#user-menu-toggle')).toBeNull();

            // act
            authSubject.next(mockUser);
            fixture.detectChanges();

            // assert
            const toggle = fixture.nativeElement.querySelector('#user-menu-toggle');
            expect(toggle).toBeTruthy();
            expect(fixture.nativeElement.textContent).toContain('Test User');
        });

        it('should show dropdown menu in DOM when toggled', () => {
            // arrange
            authSubject.next(mockUser);
            fixture.detectChanges();
            const toggle = fixture.nativeElement.querySelector('#user-menu-toggle') as HTMLElement;

            // act
            toggle.click();
            fixture.detectChanges();

            // assert
            const menu = fixture.nativeElement.querySelector('.dropdown-menu') as HTMLElement;
            expect(menu.classList).toContain('show');
            expect(toggle.getAttribute('aria-expanded')).toBe('true');
        });

        it('should close dropdown menu in DOM on outside click', () => {
            // arrange
            authSubject.next(mockUser);
            fixture.detectChanges();
            const toggle = fixture.nativeElement.querySelector('#user-menu-toggle') as HTMLElement;
            toggle.click();
            fixture.detectChanges();

            // act
            document.body.click();
            fixture.detectChanges();

            // assert
            const menu = fixture.nativeElement.querySelector('.dropdown-menu') as HTMLElement;
            expect(menu.classList).not.toContain('show');
        });

        it('should close dropdown menu in DOM on escape key', () => {
            // arrange
            authSubject.next(mockUser);
            fixture.detectChanges();
            const toggle = fixture.nativeElement.querySelector('#user-menu-toggle') as HTMLElement;
            toggle.click();
            fixture.detectChanges();

            // act
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            fixture.detectChanges();

            // assert
            const menu = fixture.nativeElement.querySelector('.dropdown-menu') as HTMLElement;
            expect(menu.classList).not.toContain('show');
        });
    });

    describe('Integration tests', () => {
        it('should inject AuthService', () => {
            // assert
            expect(component.authService).toBeTruthy();
        });

        it('should handle multiple sign in/out cycles', async () => {
            // arrange
            authService.signInWithGoogle.and.returnValue(Promise.resolve());
            authService.signOut.and.returnValue(Promise.resolve());

            // act
            await component.signIn();
            await component.signOut();
            await component.signIn();
            await component.signOut();

            // assert
            expect(authService.signInWithGoogle).toHaveBeenCalledTimes(2);
            expect(authService.signOut).toHaveBeenCalledTimes(2);
        });

        it('should handle sign in after sign out error', async () => {
            // arrange
            authService.signOut.and.returnValue(Promise.reject(new Error('Sign out error')));
            authService.signInWithGoogle.and.returnValue(Promise.resolve());

            // act
            await component.signOut();
            await component.signIn();

            // assert
            expect(authService.signOut).toHaveBeenCalled();
            expect(authService.signInWithGoogle).toHaveBeenCalled();
        });
    });
});

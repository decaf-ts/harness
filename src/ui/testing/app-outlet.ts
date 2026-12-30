/**
 * @module ui/testing/app-outlet
 * @description An application with the page stack of the real one, for the specs that walk between pages.
 */
import { Component } from '@angular/core';
import { IonRouterOutlet } from '@ionic/angular';

/** The application: only its page stack, which keeps the pages left behind. */
@Component({ selector: 'ngx-test-app', standalone: true, imports: [IonRouterOutlet], template: '<ion-router-outlet />' })
export class TestAppComponent {}

/** Another page of the application. */
@Component({ selector: 'ngx-test-home', standalone: true, template: '<p>home</p>' })
export class TestHomeComponent {}

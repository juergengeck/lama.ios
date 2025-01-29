/**
 * Type declarations for ONE object interfaces
 * Following the pattern from one.models to properly integrate with one.core types
 */

declare module '@OneObjectInterfaces' {
    export interface OneCertificateInterfaces {}

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {}

    export interface OneIdObjectInterfaces {}

    export interface OneVersionedObjectInterfaces {}

    export interface OneCrdtObjectInterfaces {}
} 
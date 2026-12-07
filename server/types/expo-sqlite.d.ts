// The server reuses the app's migration file, which mentions expo-sqlite only for a type.
declare module 'expo-sqlite' {
  export interface SQLiteDatabase {
    execAsync(source: string): Promise<void>;
    getFirstAsync<T>(source: string): Promise<T | null>;
    withTransactionAsync(task: () => Promise<void>): Promise<void>;
  }
}

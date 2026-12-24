import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { BrandService } from 'app/services/brand.service';
import { URL_data_tables_doc } from 'app/utils/util';
import { AuthService } from 'app/core/auth.service';
import { NotifyService } from 'app/core/notify.service';
import { LoggerService } from 'app/services/logger/logger.service';
import { LocalDbService } from 'app/services/users-local-db.service';
import { DataTablesService } from 'app/services/data-tables.service';
import {
  Column,
  ColumnInput,
  ColumnType,
  ConditionOperator,
  DataTable,
  isValidColumnName,
  MatchMode,
  RowData,
  RowDocument,
  RowListItem,
  RowCondition,
  RowSearchRequest,
  sortColumns,
} from 'app/models/data-tables.model';
import {
  CreateTableModalComponent,
  CreateTableModalData,
  CreateTableModalResult,
} from './modals/create-table-modal.component';
import { AppConfigService } from '../services/app-config.service';
import {
  DATA_TABLE_COLUMN_TYPE_OPTIONS,
  DataTableColumnTypeOption,
  datetimeLocalToIso,
  finalizeNumberCellValue,
  formatNumberCellDisplay,
  isLikelyPersistedApiErrorText,
  isRequestEntityTooLargeError,
  isApiErrorPayload,
  isTableSizeLimitExceededError,
  isStringCellWithinByteLimit,
  isValidNumberInputDraft,
  isoToDatetimeLocal,
  normalizeNumberDecimalSeparator,
  parseNumberCellValue,
  formatTableDataSizeLabel,
  resolveDataTableMaxSizeLabel,
} from './data-tables-column-types.util';
import {
  finalizeTtlCellValue,
  formatTtlCellDisplay,
  isValidTtlSeconds,
  parseTtlCellValue,
} from './data-tables-ttl.util';
import {
  defaultOperatorForColumnType,
  FilterOperatorOption,
  operatorNeedsValue,
  operatorsForColumnType,
} from './data-tables-filter.util';
import { RoleService } from 'app/services/role.service';


const Swal = require('sweetalert2');

interface ColumnView {
  id: string;
  name: string;
  type: ColumnType;
}

interface EditableRow {
  localId: string;
  _id?: string;
  data: RowData;
  isSaving?: boolean;
  pendingCellSave?: boolean;
}

interface FilterConditionDraft {
  localId: string;
  column: string;
  columnType: ColumnType | null;
  operator: ConditionOperator | null;
  /** UI draft; serialized on apply */
  value: string | boolean | null;
}

@Component({
  selector: 'appdashboard-data-tables',
  templateUrl: './data-tables.component.html',
  styleUrls: ['./data-tables.component.scss', './data-tables-type-select.shared.scss'],
})
export class DataTablesComponent implements OnInit {

  @ViewChild('filterPopover') filterPopoverRef?: ElementRef<HTMLElement>;

  /** Row bulk-delete checkboxes — hidden until feature is ready. */
  readonly showRowSelectionColumn = false;

  public hideHelpLink: boolean;

  /** UI-only trailing column with row delete action (not part of table schema). */
  readonly showDeleteRowColumn = true;

  readonly rowsPageSize = 40;
  dataTableMaxSizeLabel = '';
  currentRowsPage = 1;

  tables: DataTable[] = [];
  selectedTable: DataTable | null = null;
  selectedTableId: string | null = null;
  rows: EditableRow[] = [];
  columnMenuTarget: ColumnView | null = null;
  isRenamingTableTitle = false;
  renameTableDraft = '';
  renameTableError = '';
  isRenamingTableSaving = false;
  renamingColumnId: string | null = null;
  renameColumnDraft = '';
  isRenamingColumnSaving = false;
  selectedRowIds = new Set<string>();

  isLoadingTables = true;
  isLoadingRows = false;
  /** Ignores stale listRows responses when a newer load has started (e.g. filter then reset). */
  private rowsLoadSeq = 0;
  private rowsLoadSub: Subscription | null = null;
  rowSearchQuery = '';
  private rowSearchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  isDeletingRows = false;
  deletingRowId: string | null = null;
  isDeletingTable = false;

  isFilterPopoverOpen = false;
  filterMustMatch: MatchMode = 'any';
  filterDraftConditions: FilterConditionDraft[] = [];
  /** Stable column list for the filter popover (avoid recreating arrays each CD). */
  filterColumnOptions: ColumnView[] = [];
  private activeRowFilter: RowSearchRequest | null = null;

  readonly matchModeOptions: Array<{ value: MatchMode; labelKey: string }> = [
    { value: 'any', labelKey: 'DataTables.MatchAny' },
    { value: 'all', labelKey: 'DataTables.MatchAll' },
  ];

  readonly booleanFilterValueOptions: Array<{ value: boolean; labelKey: string }> = [
    { value: true, labelKey: 'DataTables.BooleanTrue' },
    { value: false, labelKey: 'DataTables.BooleanFalse' },
  ];

  readonly filterPopoverPositions: ConnectedPosition[] = [
    {
      originX: 'end',
      originY: 'bottom',
      overlayX: 'end',
      overlayY: 'top',
      offsetY: 8,
    },
    {
      originX: 'start',
      originY: 'bottom',
      overlayX: 'start',
      overlayY: 'top',
      offsetY: 8,
    },
  ];

  get totalRowsPages(): number {
    return Math.max(1, Math.ceil(this.rows.length / this.rowsPageSize));
  }

  get pagedRows(): EditableRow[] {
    const start = (this.currentRowsPage - 1) * this.rowsPageSize;
    return this.rows.slice(start, start + this.rowsPageSize);
  }

  get showRowsPagination(): boolean {
    return !this.isLoadingRows && this.rows.length > this.rowsPageSize;
  }

  /** Total rows from API `stats.rows` (not affected by search filters). */
  get totalTableRowCount(): number {
    const rows = this.selectedTable?.stats?.rows;
    return typeof rows === 'number' && rows >= 0 ? rows : 0;
  }

  get dataTableCurrentSizeLabel(): string {
    return formatTableDataSizeLabel(this.selectedTable?.stats?.sizeBytes);
  }

  isAddColumnPopoverOpen = false;
  isSavingColumn = false;
  isDeletingColumn = false;
  newColumnName = '';
  newColumnType: ColumnType = 'string';

  readonly columnTypes: DataTableColumnTypeOption[] = DATA_TABLE_COLUMN_TYPE_OPTIONS;

  readonly addColumnPopoverPositions: ConnectedPosition[] = [
    {
      originX: 'end',
      originY: 'bottom',
      overlayX: 'end',
      overlayY: 'top',
      offsetY: 8,
    },
    {
      originX: 'start',
      originY: 'bottom',
      overlayX: 'start',
      overlayY: 'top',
      offsetY: 8,
    },
  ];

  private localIdCounter = 0;
  private id_project = '';
  private shouldFocusFirstColumnCell = false;
  private isAutoFocusingFirstCell = false;

  constructor(
    private dialog: MatDialog,
    private appConfigService: AppConfigService,
    private brandService: BrandService,
    private dataTablesService: DataTablesService,
    private logger: LoggerService,
    private notify: NotifyService,
    private translate: TranslateService,
    private auth: AuthService,
    private route: ActivatedRoute,
    private router: Router,
    private localDbService: LocalDbService,
    private cdr: ChangeDetectorRef,
    private roleService: RoleService,

  ) {
    const brand = this.brandService.getBrand();
    this.hideHelpLink = brand['DOCS'];
  }

  /** Data Tables is available only when DTB is present in the public key and is not F */
  private isDataTablesEnabled(): boolean {
    const publicKey = this.appConfigService.getConfig()?.t2y12PruGU9wUtEGzBJfolMIgK;
    const dtbKey = publicKey?.split('-').find(key => key.startsWith('DTB'));
    return !!dtbKey && dtbKey.split(':')[1] !== 'F';
  }

  ngOnInit(): void {
    if (!this.isDataTablesEnabled()) {
      const projectId = this.route.snapshot.paramMap.get('projectid');
      this.router.navigate(['project/' + projectId + '/home'], { replaceUrl: true });
      return;
    }
    this.roleService.checkRoleForCurrentProject('datatables');
    this.dataTableMaxSizeLabel = resolveDataTableMaxSizeLabel(
      this.appConfigService.getConfig()?.defaultTableMaxSizeBytes,
    );
    this.id_project = this.route.snapshot.paramMap.get('projectid') || '';
    this.auth.project_bs.subscribe((project) => {
      if (project?._id) {
        this.id_project = project._id;
      }
    });
    this.loadTables();
  }

  goToDataTablesDoc(): void {
    window.open(URL_data_tables_doc, '_blank');
  }

  // ─── Data loading ────────────────────────────────────────────────────────

  private loadTables(): void {
    this.isLoadingTables = true;
    this.dataTablesService.listTables().subscribe({
      next: (tables) => {
        this.tables = tables || [];
        this.isLoadingTables = false;
        this.selectInitialTable();
        this.logger.log('[DATA-TABLES] loaded tables', this.tables);
      },
      error: (err) => {
        this.isLoadingTables = false;
        this.logger.error('[DATA-TABLES] listTables error', err);
      },
    });
  }

  private loadTableRows(table: DataTable, search?: RowSearchRequest): void {
    this.clearRowSelection();
    this.currentRowsPage = 1;

    if (!table._id) {
      this.rows = this.buildRowsFromLoaded(table.schema, []);
      this.maybeFocusFirstColumnCell();
      return;
    }

    const isFilteredRequest = !!search?.conditions?.length;
    const loadSeq = ++this.rowsLoadSeq;
    this.rowsLoadSub?.unsubscribe();
    this.isLoadingRows = true;
    this.rowsLoadSub = this.dataTablesService.listRows(table._id, search).subscribe({
      next: (loadedRows) => {
        if (loadSeq !== this.rowsLoadSeq) {
          return;
        }
        const rows = Array.isArray(loadedRows) ? loadedRows : [];
        if (!Array.isArray(loadedRows)) {
          this.logger.error('[DATA-TABLES] listRows returned non-array payload', loadedRows);
        }
        this.rows = this.buildRowsFromLoaded(table.schema, rows);
        this.syncRowsPagination();
        this.isLoadingRows = false;
        this.maybeFocusFirstColumnCell();
      },
      error: (err) => {
        if (loadSeq !== this.rowsLoadSeq) {
          return;
        }
        this.isLoadingRows = false;
        this.logger.error('[DATA-TABLES] listRows error', err);
        if (isFilteredRequest) {
          // Keep current rows visible: a failed filter must not wipe the grid.
          this.clearActiveRowFilter();
          this.rowSearchQuery = '';
          this.notify.showWidgetStyleUpdateNotification(
            this.translate.instant('DataTables.FilterFailed'),
            4,
            'report_problem',
          );
          this.loadTableRows(table);
          return;
        }
        this.rows = this.buildRowsFromLoaded(table.schema, []);
        this.maybeFocusFirstColumnCell();
      },
    });
  }

  private buildRowsFromLoaded(schema: Column[] | undefined, loaded: RowListItem[]): EditableRow[] {
    const columns = sortColumns(schema);
    if (!columns.length) {
      return [];
    }
    if (!loaded.length) {
      return [];
    }
    return loaded.map((item, index) => {
      const row = this.toEditableRow(item, columns, index);
      this.seedCommittedCellValues(row, columns);
      return row;
    });
  }

  private toEditableRow(item: RowListItem, schema: Column[], index: number): EditableRow {
    const rowId = item._id;
    const payload: RowData = { ...item };
    delete payload._id;

    return {
      localId: rowId || `row-${index}-${this.newLocalId()}`,
      _id: rowId,
      data: this.normalizeRowData(payload, schema),
    };
  }

  private createEmptyRow(schema: Column[]): EditableRow {
    const data: RowData = {};
    schema.forEach((col) => {
      data[col.name] = this.defaultCellValue(col.type);
    });
    return { localId: this.newLocalId(), data };
  }

  private defaultCellValue(type: ColumnType): unknown {
    switch (type) {
      case 'boolean':
        return false;
      case 'number':
      case 'ttl':
        return null;
      default:
        return '';
    }
  }

  private normalizeRowData(data: RowData, schema: Column[]): RowData {
    const normalized: RowData = {};
    schema.forEach((col) => {
      let value = data?.[col.name];
      if (col.type === 'string' && isLikelyPersistedApiErrorText(value)) {
        value = this.defaultCellValue(col.type);
      }
      normalized[col.name] = value ?? this.defaultCellValue(col.type);
    });
    return normalized;
  }

  private serializeRowData(data: RowData, schema: Column[]): RowData {
    const serialized: RowData = {};
    schema.forEach((col) => {
      serialized[col.name] = this.serializeCellValue(data[col.name], col.type);
    });
    return serialized;
  }

  private serializeCellValue(value: unknown, type: ColumnType): unknown {
    if (type === 'string') {
      if (value === null || value === undefined || value === '') {
        return null;
      }
      return value;
    }

    if (value === '' || value === undefined) {
      return null;
    }
    if (type === 'number') {
      if (value === null) { return null; }
      const num = typeof value === 'number' ? value : Number(value);
      return Number.isNaN(num) ? null : num;
    }
    if (type === 'ttl') {
      if (value === null || value === undefined || value === '') {
        return null;
      }
      return finalizeTtlCellValue(value);
    }
    if (type === 'boolean') {
      return !!value;
    }
    if (type === 'datetime') {
      if (value === null || value === undefined || value === '') {
        return null;
      }
      const date = new Date(String(value));
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
    return value;
  }

  private mergeRowDataFromServer(local: RowData, server: RowData | undefined, schema: Column[]): RowData {
    const merged = this.normalizeRowData(server, schema);
    schema.forEach((col) => {
      const localValue = local[col.name];
      if (this.cellHasValue(localValue, col.type)) {
        merged[col.name] = localValue;
        return;
      }

      // Keep explicit clears (empty/null) instead of stale server values.
      if (localValue === '' || localValue === null) {
        merged[col.name] = this.defaultCellValue(col.type);
      }
    });
    return merged;
  }

  private newLocalId(): string {
    this.localIdCounter += 1;
    return `local-${Date.now()}-${this.localIdCounter}`;
  }

  private rowHasAnyValue(row: EditableRow): boolean {
    const schema = sortColumns(this.selectedTable?.schema);
    return schema.some((col) => this.cellHasValue(row.data[col.name], col.type));
  }

  private cellHasValue(value: unknown, type: ColumnType): boolean {
    if (type === 'boolean') {
      return value === true || value === false;
    }
    if (type === 'number' || type === 'ttl') {
      return value !== null && value !== undefined && value !== '';
    }
    return value !== '' && value != null;
  }

  private applyTableUpdate(tableId: string, updated: DataTable): DataTable {
    const merged: DataTable = {
      ...(this.selectedTable || {}),
      ...updated,
      schema: updated.schema || this.selectedTable?.schema,
      stats: updated.stats !== undefined ? updated.stats : this.selectedTable?.stats,
    };
    const index = this.tables.findIndex((t) => t._id === tableId);
    if (index >= 0) {
      this.tables[index] = merged;
      this.tables = [...this.tables];
    }
    this.selectedTable = merged;
    this.selectedTableId = merged._id || null;
    return merged;
  }

  private refreshSelectedTableStats(onComplete?: () => void): void {
    const tableId = this.selectedTable?._id;
    if (!tableId) {
      onComplete?.();
      return;
    }

    this.dataTablesService.listTables().subscribe({
      next: (tables) => {
        this.tables = tables || [];
        const updated = this.tables.find((table) => table._id === tableId);
        if (updated) {
          this.applyTableUpdate(tableId, updated);
        }
        this.cdr.markForCheck();
        onComplete?.();
      },
      error: (err) => {
        this.logger.error('[DATA-TABLES] refreshSelectedTableStats error', err);
        onComplete?.();
      },
    });
  }

  // ─── Sidebar / last-table persistence ───────────────────────────────────

  private lastTableStorageKey(): string {
    return `last_datatable-${this.id_project}`;
  }

  private persistLastTable(table: DataTable): void {
    if (!this.id_project || !table._id) { return; }
    this.localDbService.setInStorage(this.lastTableStorageKey(), table._id);
  }

  private getStoredTableId(): string | null {
    if (!this.id_project) { return null; }
    return this.localDbService.getFromStorage(this.lastTableStorageKey()) || null;
  }

  private selectInitialTable(): void {
    if (!this.tables.length) {
      this.selectedTable = null;
      this.selectedTableId = null;
      this.rows = [];
      return;
    }

    const storedId = this.getStoredTableId();
    const fromStorage = storedId
      ? this.tables.find((t) => t._id === storedId)
      : null;
    const tableToSelect = fromStorage || this.tables[0];

    if (storedId && !fromStorage) {
      this.localDbService.removeFromStorage(this.lastTableStorageKey());
    }

    this.selectTable(tableToSelect);
  }

  private selectTable(table: DataTable, options?: { focusFirstColumnCell?: boolean }): void {
    this.cancelRenameTableTitle();
    this.cancelRenameColumn();
    this.closeFilterPopover();
    this.clearActiveRowFilter();
    this.rowSearchQuery = '';
    this.currentRowsPage = 1;
    this.selectedTableId = table._id || null;
    this.selectedTable = table;
    this.persistLastTable(table);
    this.shouldFocusFirstColumnCell = !!options?.focusFirstColumnCell;
    this.loadTableRows(table);
  }

  onRefreshTable(): void {
    const table = this.selectedTable;
    if (!table) { return; }
    this.refreshSelectedTableStats(() => {
      this.loadTableRows(table, this.buildRowSearchRequest());
    });
  }

  onRowSearchChange(): void {
    if (this.rowSearchDebounceTimer) {
      clearTimeout(this.rowSearchDebounceTimer);
    }
    this.rowSearchDebounceTimer = setTimeout(() => {
      const table = this.selectedTable;
      if (!table) { return; }
      // Text search replaces advanced filters
      this.clearActiveRowFilter();
      this.loadTableRows(table, this.buildRowSearchRequest());
    }, 300);
  }

  clearRowSearch(): void {
    if (this.rowSearchDebounceTimer) {
      clearTimeout(this.rowSearchDebounceTimer);
      this.rowSearchDebounceTimer = null;
    }
    this.rowSearchQuery = '';
    this.clearActiveRowFilter();
    const table = this.selectedTable;
    if (table) {
      this.loadTableRows(table);
    }
  }

  get hasActiveRowFilter(): boolean {
    return !!this.activeRowFilter?.conditions?.length;
  }

  get activeRowFilterConditionCount(): number {
    return this.activeRowFilter?.conditions?.length || 0;
  }

  toggleFilterPopover(): void {
    if (this.isFilterPopoverOpen) {
      this.closeFilterPopover();
      return;
    }
    this.filterColumnOptions = this.getColumns(this.selectedTable);
    this.syncFilterDraftFromActive();
    if (!this.filterDraftConditions.length && this.filterColumnOptions.length) {
      this.addFilterCondition();
    }
    this.isFilterPopoverOpen = true;
    this.scrollFilterPopoverToBottom();
  }

  closeFilterPopover(): void {
    this.isFilterPopoverOpen = false;
  }

  addFilterCondition(): void {
    if (!this.canAddFilterCondition) { return; }
    this.filterDraftConditions = [
      ...this.filterDraftConditions,
      {
        localId: `flt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        column: '',
        columnType: null,
        operator: 'contains',
        value: '',
      },
    ];
    if (this.isFilterPopoverOpen) {
      this.scrollFilterPopoverToBottom();
    }
  }

  private scrollFilterPopoverToBottom(): void {
    setTimeout(() => {
      const el = this.filterPopoverRef?.nativeElement;
      if (!el) { return; }
      el.scrollTop = el.scrollHeight;
    });
  }

  removeFilterCondition(localId: string): void {
    this.filterDraftConditions = this.filterDraftConditions.filter((c) => c.localId !== localId);
  }

  getOperatorsForCondition(condition: FilterConditionDraft): FilterOperatorOption[] {
    return operatorsForColumnType(condition.columnType || 'string');
  }

  filterConditionNeedsValue(condition: FilterConditionDraft): boolean {
    return !!condition.operator && operatorNeedsValue(condition.operator);
  }

  isFilterColumnMissing(condition: FilterConditionDraft): boolean {
    return !condition.column;
  }

  showFilterValueRequired(condition: FilterConditionDraft): boolean {
    if (this.isFilterColumnMissing(condition)) {
      return true;
    }
    return this.isFilterValueMissing(condition);
  }

  isFilterValueMissing(condition: FilterConditionDraft): boolean {
    if (!this.filterConditionNeedsValue(condition)) {
      return false;
    }
    if (condition.columnType === 'boolean') {
      return condition.value !== true && condition.value !== false;
    }
    if (condition.value === null || condition.value === undefined) {
      return true;
    }
    return String(condition.value).trim() === '';
  }

  showFilterTtlInvalidError(condition: FilterConditionDraft): boolean {
    if (condition.columnType !== 'ttl' || !this.filterConditionNeedsValue(condition)) {
      return false;
    }
    if (this.isFilterValueMissing(condition)) {
      return false;
    }
    return !isValidTtlSeconds(condition.value);
  }

  isFilterConditionComplete(condition: FilterConditionDraft): boolean {
    if (!condition.column || !condition.operator) {
      return false;
    }
    if (this.filterConditionNeedsValue(condition) && this.isFilterValueMissing(condition)) {
      return false;
    }
    if (this.showFilterTtlInvalidError(condition)) {
      return false;
    }
    return true;
  }

  get canAddFilterCondition(): boolean {
    if (!this.filterColumnOptions.length) {
      return false;
    }
    return this.filterDraftConditions.every((c) => this.isFilterConditionComplete(c));
  }

  get canApplyFilter(): boolean {
    if (!this.filterDraftConditions.length) {
      return true;
    }
    return this.filterDraftConditions.every((c) => this.isFilterConditionComplete(c));
  }

  onFilterColumnChange(condition: FilterConditionDraft): void {
    const col = this.filterColumnOptions.find((c) => c.name === condition.column);
    if (!col) {
      condition.column = '';
      condition.columnType = null;
      condition.operator = 'contains';
      condition.value = '';
      return;
    }
    condition.columnType = col.type;
    condition.operator = defaultOperatorForColumnType(col.type);
    condition.value = col.type === 'boolean' ? true : '';
  }

  onFilterOperatorChange(condition: FilterConditionDraft): void {
    if (!condition.operator || !operatorNeedsValue(condition.operator)) {
      condition.value = null;
    } else if (condition.value === null) {
      condition.value = condition.columnType === 'boolean' ? true : '';
    }
  }

  applyFilterPopover(): void {
    const table = this.selectedTable;
    if (!table || !this.canApplyFilter) { return; }

    const conditions = this.serializeFilterDraftConditions();
    if (!conditions.length) {
      this.clearActiveRowFilter();
      this.rowSearchQuery = '';
      this.closeFilterPopover();
      this.loadTableRows(table);
      return;
    }

    this.activeRowFilter = {
      must_match: this.filterMustMatch,
      conditions,
    };
    this.rowSearchQuery = '';
    this.closeFilterPopover();
    this.loadTableRows(table, this.activeRowFilter);
  }

  clearFilterPopover(): void {
    const table = this.selectedTable;
    this.filterMustMatch = 'any';
    this.filterDraftConditions = [];
    this.clearActiveRowFilter();
    this.rowSearchQuery = '';
    this.closeFilterPopover();
    if (table) {
      // Bump load seq / abort in-flight filtered list, then reload unfiltered + refresh stats.
      this.refreshSelectedTableStats(() => {
        this.loadTableRows(table);
      });
    }
  }

  onResetFilterFromBadge(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.clearFilterPopover();
  }

  private clearActiveRowFilter(): void {
    this.activeRowFilter = null;
    this.filterDraftConditions = [];
    this.filterMustMatch = 'any';
  }

  private syncFilterDraftFromActive(): void {
    if (this.activeRowFilter?.conditions?.length) {
      this.filterMustMatch = this.activeRowFilter.must_match || 'any';
      this.filterDraftConditions = this.activeRowFilter.conditions.map((c, index) => {
        const columnType = this.filterColumnOptions.find((col) => col.name === c.column)?.type || 'string';
        return {
          localId: `flt_active_${index}_${c.column}`,
          column: c.column,
          columnType,
          operator: c.operator,
          value: this.conditionValueToDraft(c, columnType),
        };
      });
      return;
    }
    this.filterMustMatch = 'any';
    this.filterDraftConditions = [];
  }

  private conditionValueToDraft(
    condition: RowCondition,
    columnType: ColumnType,
  ): string | boolean | null {
    if (!operatorNeedsValue(condition.operator)) {
      return null;
    }
    if (columnType === 'boolean') {
      return condition.value === true || condition.value === 'true';
    }
    if (columnType === 'datetime') {
      return isoToDatetimeLocal(condition.value);
    }
    if (condition.value === null || condition.value === undefined) {
      return '';
    }
    return String(condition.value);
  }

  private serializeFilterDraftConditions(): RowCondition[] {
    const schemaNames = new Set(this.filterColumnOptions.map((c) => c.name));
    const result: RowCondition[] = [];

    for (const draft of this.filterDraftConditions) {
      if (!draft.column || !draft.operator || !schemaNames.has(draft.column)) {
        continue;
      }
      if (!operatorNeedsValue(draft.operator)) {
        result.push({ column: draft.column, operator: draft.operator });
        continue;
      }

      if (!draft.columnType) {
        continue;
      }

      const serialized = this.serializeFilterValue(draft.value, draft.columnType);
      if (serialized === undefined) {
        continue;
      }
      result.push({
        column: draft.column,
        operator: draft.operator,
        value: serialized,
      });
    }

    return result;
  }

  private serializeFilterValue(
    value: string | boolean | null,
    type: ColumnType,
  ): string | number | boolean | undefined {
    if (type === 'boolean') {
      return value === true || value === 'true';
    }
    if (value === null || value === undefined) {
      return undefined;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    const trimmed = String(value).trim();
    if (!trimmed) {
      return undefined;
    }
    if (type === 'number') {
      const parsed = parseNumberCellValue(trimmed);
      return typeof parsed === 'number' ? parsed : undefined;
    }
    if (type === 'ttl') {
      const parsed = parseTtlCellValue(trimmed);
      // Keep numeric seconds in the query (same as number filters); never send a string.
      return typeof parsed === 'number' ? parsed : undefined;
    }
    if (type === 'datetime') {
      return datetimeLocalToIso(trimmed) || undefined;
    }
    return trimmed;
  }

  private buildRowSearchRequest(): RowSearchRequest | undefined {
    if (this.activeRowFilter?.conditions?.length) {
      return this.activeRowFilter;
    }

    const query = (this.rowSearchQuery || '').trim();
    if (!query) { return undefined; }

    const schema = sortColumns(this.selectedTable?.schema);
    const conditions: RowCondition[] = [];

    schema
      .filter((col) => col.type === 'string')
      .forEach((col) => {
        conditions.push({
          column: col.name,
          operator: 'contains',
          value: query,
        });
      });

    const numericQuery = this.parseSearchNumber(query);
    if (numericQuery !== null) {
      schema
        .filter((col) => col.type === 'number' || col.type === 'ttl')
        .forEach((col) => {
          conditions.push({
            column: col.name,
            operator: 'equal',
            value: numericQuery,
          });
        });
    }

    if (!conditions.length) { return undefined; }

    return {
      must_match: 'any',
      conditions,
    };
  }

  trackByFilterConditionId = (_: number, condition: FilterConditionDraft): string => condition.localId;

  private parseSearchNumber(query: string): number | null {
    const parsed = parseNumberCellValue(query);
    return typeof parsed === 'number' ? parsed : null;
  }

  onSelectTable(table: DataTable): void {
    this.selectTable(table);
    // Refresh /tables so stats (e.g. size) stay up to date when switching tables
    this.refreshSelectedTableStats();
  }

  isTableSelected(table: DataTable): boolean {
    if (!this.selectedTableId || !table._id) {
      return table === this.selectedTable;
    }
    return table._id === this.selectedTableId;
  }

  getTableRowCount(table: DataTable): number {
    const rows = table.stats?.rows;
    return typeof rows === 'number' && rows >= 0 ? rows : 0;
  }

  trackByTableId = (_: number, t: DataTable): string => t._id || t.name || '';

  // ─── Columns view ────────────────────────────────────────────────────────

  getColumns(table: DataTable | null): ColumnView[] {
    return sortColumns(table?.schema).map((col) => ({
      id: col.id,
      name: col.name,
      type: col.type,
    }));
  }

  getTableBodyColspan(): number {
    const dataCols = this.getColumns(this.selectedTable).length;
    if (!dataCols) { return 1; }
    let cols = dataCols;
    if (this.showRowSelectionColumn) { cols += 1; }
    if (this.showDeleteRowColumn) { cols += 1; }
    return cols;
  }

  isDeletingRow(row: EditableRow): boolean {
    return this.deletingRowId === row.localId;
  }

  canDeleteColumn(): boolean {
    return this.getColumns(this.selectedTable).length > 1;
  }

  trackByColumnId = (_: number, c: ColumnView): string => c.id || c.name;

  // Always use localId so assigning server `_id` after insert does not remount the row (loses cell focus).
  trackByRowId = (_: number, row: EditableRow): string => row.localId;

  // ─── Create table modal ─────────────────────────────────────────────────

  openCreateTableModal(): void {
    const ref = this.dialog.open<CreateTableModalComponent, CreateTableModalData, CreateTableModalResult>(
      CreateTableModalComponent,
      {
        width: '520px',
        autoFocus: false,
        disableClose: true,
        data: {
          existingTableNames: this.tables.map((t) => t.name || ''),
        },
      },
    );

    ref.afterClosed().subscribe((result) => {
      if (!result) { return; }
      this.createTable(result.name, result.schema);
    });
  }

  private createTable(name: string, schema: ColumnInput[]): void {
    if (!schema.length) {
      return;
    }
    this.dataTablesService.createTable({ name, schema }).subscribe({
      next: (table) => {
        this.logger.log('[DATA-TABLES] table created', table);
        this.tables = [...this.tables, table];
        this.insertInitialRowAndSelect(table);
      },
      error: (err) => {
        this.logger.error('[DATA-TABLES] createTable error', err);
      },
    });
  }

  private insertInitialRowAndSelect(table: DataTable): void {
    const tableId = table._id;
    const schema = sortColumns(table.schema);
    if (!tableId || !schema.length) {
      this.selectTable(table, { focusFirstColumnCell: true });
      return;
    }

    const rowData = this.createEmptyRow(schema).data;
    this.dataTablesService.insertRow(tableId, {
      data: this.serializeRowData(rowData, schema),
    }).subscribe({
      next: () => {
        this.logger.log('[DATA-TABLES] initial row created');
        this.refreshSelectedTableStats(() => {
          this.selectTable(table, { focusFirstColumnCell: true });
        });
      },
      error: (err) => {
        this.logger.error('[DATA-TABLES] insertInitialRow error', err);
        this.selectTable(table, { focusFirstColumnCell: true });
      },
    });
  }

  private maybeFocusFirstColumnCell(): void {
    if (!this.shouldFocusFirstColumnCell) {
      return;
    }
    this.shouldFocusFirstColumnCell = false;
    this.scheduleFocusFirstColumnCell();
  }

  private scheduleFocusFirstColumnCell(): void {
    this.cdr.detectChanges();
    requestAnimationFrame(() => {
      setTimeout(() => this.focusFirstColumnCell(), 0);
    });
  }

  private focusBooleanCell(cellEl: HTMLElement): void {
    cellEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const checkbox = cellEl.querySelector<HTMLElement>('mat-checkbox.dt-cell-checkbox');
    const input = checkbox?.querySelector<HTMLInputElement>('.mat-checkbox-input')
      || checkbox?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    const layout = checkbox?.querySelector<HTMLElement>('.mat-checkbox-layout');
    const focusTarget = input || layout;
    if (!focusTarget) {
      return;
    }
    this.isAutoFocusingFirstCell = true;
    focusTarget.focus();
    setTimeout(() => {
      this.isAutoFocusingFirstCell = false;
    });
  }

  private focusFirstColumnCell(): void {
    const columns = this.getColumns(this.selectedTable);
    const firstCol = columns[0];
    if (!firstCol || !this.rows.length) {
      return;
    }

    const cellEl = document.querySelector<HTMLElement>('[data-dt-first-cell="true"]');
    if (!cellEl) {
      return;
    }

    if (firstCol.type === 'boolean') {
      this.focusBooleanCell(cellEl);
      return;
    }

    const input = cellEl.querySelector<HTMLInputElement>('.dt-cell-input');
    if (!input) {
      return;
    }

    cellEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.isAutoFocusingFirstCell = true;
    input.focus();
    setTimeout(() => {
      this.isAutoFocusingFirstCell = false;
    });
  }

  getRenameTableTitleInputSize(): number {
    return Math.max((this.renameTableDraft || '').length, 1);
  }

  onStartRenameTableTitle(): void {
    const table = this.selectedTable;
    if (!table || this.isRenamingTableSaving || this.isDeletingTable) { return; }
    this.isRenamingTableTitle = true;
    this.renameTableDraft = table.name || '';
    this.renameTableError = '';
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.dt-title-input');
      input?.focus();
      input?.select();
    });
  }

  onRenameTableDraftChange(): void {
    this.renameTableError = '';
  }

  onRenameTableTitleBlur(): void {
    if (!this.isRenamingTableTitle || this.isRenamingTableSaving) { return; }
    this.commitRenameTableTitle();
  }

  onRenameTableTitleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitRenameTableTitle();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelRenameTableTitle();
    }
  }

  cancelRenameTableTitle(): void {
    this.isRenamingTableTitle = false;
    this.renameTableDraft = '';
    this.renameTableError = '';
    this.isRenamingTableSaving = false;
  }

  private commitRenameTableTitle(): void {
    const table = this.selectedTable;
    const tableId = table?._id;
    if (!table || !tableId || this.isRenamingTableSaving) { return; }

    const newName = (this.renameTableDraft || '').trim();
    const currentName = (table.name || '').trim();

    if (!newName) {
      this.renameTableError = 'required';
      return;
    }

    const normalizedNewName = newName.toLowerCase();
    const duplicate = this.tables.some(
      (t) => t._id !== tableId && (t.name || '').trim().toLowerCase() === normalizedNewName,
    );
    if (duplicate) {
      this.showRenameTableNotification('DataTables.DuplicateTableName');
      this.refocusRenameTableTitleInput();
      return;
    }

    if (newName === currentName) {
      this.cancelRenameTableTitle();
      return;
    }

    this.isRenamingTableSaving = true;
    this.dataTablesService.updateTable(tableId, { name: newName }).subscribe({
      next: (updated) => {
        this.isRenamingTableSaving = false;
        this.applyTableUpdate(tableId, { ...table, ...(updated || {}), name: updated?.name || newName });
        this.cancelRenameTableTitle();
      },
      error: (err) => {
        this.isRenamingTableSaving = false;
        this.logger.error('[DATA-TABLES] updateTable (rename table) error', err);
        this.handleRenameTableApiError(err);
      },
    });
  }

  private handleRenameTableApiError(err: unknown): void {
    const httpErr = err as { status?: number; error?: { message?: string; error?: string } };
    const status = httpErr?.status;

    if (status === 409) {
      this.showRenameTableNotification('DataTables.DuplicateTableName');
      this.refocusRenameTableTitleInput();
      return;
    }

    if (status === 400) {
      const serverMessage = httpErr?.error?.message || httpErr?.error?.error;
      this.showRenameTableNotification(
        serverMessage || this.translate.instant('DataTables.RenameTableValidationError'),
        !!serverMessage,
      );
      this.refocusRenameTableTitleInput();
      return;
    }

    this.showRenameTableError();
  }

  private showRenameTableNotification(messageKeyOrText: string, isRawMessage = false): void {
    const message = isRawMessage ? messageKeyOrText : this.translate.instant(messageKeyOrText);
    this.notify.showWidgetStyleUpdateNotification(message, 4, 'report_problem');
  }

  private refocusRenameTableTitleInput(): void {
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.dt-title-input');
      input?.focus();
      input?.select();
    });
  }

  private showRenameTableError(): void {
    this.cancelRenameTableTitle();
    this.showRenameTableNotification('DataTables.RenameTableError');
  }

  onDeleteTable(): void {
    const table = this.selectedTable;
    if (!table?._id || this.isDeletingTable) { return; }

    const tableName = table.name || '';
    Swal.fire({
      title: this.translate.instant('DataTables.DeleteTable'),
      text: this.translate.instant('DataTables.DeleteTableConfirmMessage', { table_name: tableName }),
      icon: 'warning',
      showCloseButton: false,
      showCancelButton: true,
      showConfirmButton: true,
      confirmButtonText: this.translate.instant('Delete'),
      cancelButtonText: this.translate.instant('Cancel'),
      reverseButtons: true,
      focusCancel: true,
    }).then((result) => {
      if (result.isConfirmed) {
        this.deleteTable(table);
      }
    });
  }

  private deleteTable(table: DataTable): void {
    const tableId = table._id;
    if (!tableId || this.isDeletingTable) { return; }

    this.isDeletingTable = true;
    this.cancelRenameTableTitle();
    this.closeAddColumnPopover();
    this.cancelRenameColumn();
    this.clearRowSelection();

    this.dataTablesService.deleteTable(tableId).subscribe({
      next: () => {
        this.isDeletingTable = false;
        this.tables = this.tables.filter((t) => t._id !== tableId);
        if (this.getStoredTableId() === tableId) {
          this.localDbService.removeFromStorage(this.lastTableStorageKey());
        }
        this.selectInitialTable();
        this.logger.log('[DATA-TABLES] table deleted', tableId);
      },
      error: (err) => {
        this.isDeletingTable = false;
        this.logger.error('[DATA-TABLES] deleteTable error', err);
        this.showDeleteTableError();
      },
    });
  }

  private showDeleteTableError(): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant('DataTables.DeleteTableError'),
      4,
      'report_problem',
    );
  }

  get hasActiveRowSearch(): boolean {
    return !!this.rowSearchQuery.trim() || this.hasActiveRowFilter;
  }

  get showNoSearchResultsState(): boolean {
    return !this.isLoadingRows
      && this.getColumns(this.selectedTable).length > 0
      && this.rows.length === 0
      && this.hasActiveRowSearch;
  }

  get showNoRowsState(): boolean {
    return !this.isLoadingRows
      && this.getColumns(this.selectedTable).length > 0
      && this.rows.length === 0
      && !this.hasActiveRowSearch;
  }

  get isHeaderRowCheckboxDisabled(): boolean {
    return this.isLoadingRows || this.pagedRows.length === 0;
  }

  // ─── Grid actions ───────────────────────────────────────────────────────

  onAddRow(): void {
    const tableId = this.selectedTable?._id;
    const schema = sortColumns(this.selectedTable?.schema);
    if (!schema.length) { return; }

    const row = this.createEmptyRow(schema);
    this.rows = [row, ...this.rows];
    this.currentRowsPage = 1;
    this.scheduleFocusFirstColumnCell();

    if (!tableId) {
      return;
    }

    this.persistNewRow(tableId, row, schema);
  }

  nextRowsPage(): void {
    if (this.currentRowsPage * this.rowsPageSize < this.rows.length) {
      this.currentRowsPage++;
    }
  }

  prevRowsPage(): void {
    if (this.currentRowsPage > 1) {
      this.currentRowsPage--;
    }
  }

  private syncRowsPagination(): void {
    const maxPage = Math.max(1, Math.ceil(this.rows.length / this.rowsPageSize));
    if (this.currentRowsPage > maxPage) {
      this.currentRowsPage = maxPage;
    }
  }

  // ─── Row selection ─────────────────────────────────────────────────────

  get selectedRowsCount(): number {
    return this.selectedRowIds.size;
  }

  get hasRowSelection(): boolean {
    return this.selectedRowIds.size > 0;
  }

  get selectedRowsLabelParams(): { count: number } {
    return { count: this.selectedRowsCount };
  }

  isRowSelected(row: EditableRow): boolean {
    return this.selectedRowIds.has(row.localId);
  }

  isAllRowsSelected(): boolean {
    return this.pagedRows.length > 0 && this.pagedRows.every((r) => this.selectedRowIds.has(r.localId));
  }

  isSomeRowsSelected(): boolean {
    const selectedOnPage = this.pagedRows.filter((r) => this.selectedRowIds.has(r.localId)).length;
    return selectedOnPage > 0 && selectedOnPage < this.pagedRows.length;
  }

  onToggleSelectAll(checked: boolean): void {
    if (checked) {
      this.pagedRows.forEach((r) => this.selectedRowIds.add(r.localId));
    } else {
      this.pagedRows.forEach((r) => this.selectedRowIds.delete(r.localId));
    }
    this.selectedRowIds = new Set(this.selectedRowIds);
  }

  onToggleRowSelection(row: EditableRow, checked: boolean): void {
    if (checked) {
      this.selectedRowIds.add(row.localId);
    } else {
      this.selectedRowIds.delete(row.localId);
    }
    this.selectedRowIds = new Set(this.selectedRowIds);
  }

  clearRowSelection(): void {
    this.selectedRowIds = new Set();
  }

  onDeleteRow(row: EditableRow): void {
    if (this.deletingRowId || this.isDeletingRows) { return; }

    Swal.fire({
      title: this.translate.instant('DataTables.DeleteRow'),
      text: this.translate.instant('DataTables.DeleteRowConfirmMessage'),
      icon: 'warning',
      showCloseButton: false,
      showCancelButton: true,
      showConfirmButton: true,
      confirmButtonText: this.translate.instant('Delete'),
      cancelButtonText: this.translate.instant('Cancel'),
      reverseButtons: true,
      focusCancel: true,
    }).then((result) => {
      if (result.isConfirmed) {
        this.deleteRow(row);
      }
    });
  }

  private deleteRow(row: EditableRow): void {
    const tableId = this.selectedTable?._id;
    const removeLocally = (): void => {
      this.rows = this.rows.filter((r) => r.localId !== row.localId);
      this.selectedRowIds.delete(row.localId);
      this.selectedRowIds = new Set(this.selectedRowIds);
      this.syncRowsPagination();
    };

    if (!tableId || !row._id) {
      removeLocally();
      return;
    }

    this.deletingRowId = row.localId;
    this.dataTablesService.deleteRow(tableId, { id_row: row._id }).subscribe({
      next: () => {
        this.deletingRowId = null;
        removeLocally();
        this.refreshSelectedTableStats();
        this.logger.log('[DATA-TABLES] row deleted', row._id);
      },
      error: (err) => {
        this.deletingRowId = null;
        this.logger.error('[DATA-TABLES] deleteRow error', err);
        this.showDeleteRowsError();
      },
    });
  }

  deleteSelectedRows(): void {
    const tableId = this.selectedTable?._id;
    const selected = this.rows.filter((r) => this.selectedRowIds.has(r.localId));
    if (!selected.length || this.isDeletingRows) { return; }

    const removeIds = new Set(selected.map((r) => r.localId));
    const toDeleteOnServer = selected.filter((r) => r._id);

    const removeLocally = (): void => {
      this.rows = this.rows.filter((r) => !removeIds.has(r.localId));
      this.clearRowSelection();
      this.syncRowsPagination();
    };

    if (!tableId || !toDeleteOnServer.length) {
      removeLocally();
      return;
    }

    this.isDeletingRows = true;
    forkJoin(
      toDeleteOnServer.map((row) =>
        this.dataTablesService.deleteRow(tableId, { id_row: row._id! }).pipe(
          catchError((err) => {
            this.logger.error('[DATA-TABLES] deleteRow error', err);
            return of(null);
          }),
        ),
      ),
    ).pipe(finalize(() => { this.isDeletingRows = false; }))
      .subscribe({
        next: () => {
          removeLocally();
          this.refreshSelectedTableStats();
          this.logger.log('[DATA-TABLES] selected rows deleted');
        },
        error: (err) => {
          this.logger.error('[DATA-TABLES] deleteSelectedRows error', err);
          this.showDeleteRowsError();
        },
      });
  }

  private showDeleteRowsError(): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant('DataTables.DeleteRowsError'),
      4,
      'report_problem',
    );
  }

  focusedDatetimeCellKey: string | null = null;
  focusedNumberCellKey: string | null = null;
  focusedStringCellKey: string | null = null;
  private numberCellEditDrafts = new Map<string, string>();
  private stringCellEditDrafts = new Map<string, string>();
  private cellEditSnapshots = new Map<string, unknown>();
  private lastCommittedCellValues = new Map<string, unknown>();
  private datetimeOpenedByPointer = false;
  private datetimePickerOpen = false;
  private datetimeClosingPicker = false;

  getDatetimeLocalValue(row: EditableRow, columnName: string): string {
    return isoToDatetimeLocal(row.data[columnName]);
  }

  setDatetimeLocalValue(row: EditableRow, columnName: string, value: string): void {
    row.data[columnName] = datetimeLocalToIso(value) ?? '';
  }

  getDatetimeCellKey(row: EditableRow, columnName: string): string {
    return `${row.localId}:${columnName}`;
  }

  isDatetimeCellFocused(row: EditableRow, columnName: string): boolean {
    return this.focusedDatetimeCellKey === this.getDatetimeCellKey(row, columnName);
  }

  hasDatetimeValue(row: EditableRow, columnName: string): boolean {
    return !!this.getDatetimeLocalValue(row, columnName);
  }

  onDatetimeMouseDown(): void {
    this.datetimeOpenedByPointer = true;
  }

  getColumnHeaderId(col: ColumnView): string {
    return `dt-col-${col.id}`;
  }

  getCellAutocomplete(row: EditableRow, col: ColumnView): string {
    return `nope-${row.localId}-${col.id}`;
  }

  getNumberCellKey(row: EditableRow, columnName: string): string {
    return `${row.localId}:${columnName}`;
  }

  getNumberCellDisplayValue(row: EditableRow, columnName: string): string {
    const key = this.getNumberCellKey(row, columnName);
    if (this.focusedNumberCellKey === key) {
      const draft = this.numberCellEditDrafts.get(key);
      if (draft !== undefined) {
        return draft;
      }
      return formatNumberCellDisplay(row.data[columnName], true);
    }
    return formatNumberCellDisplay(row.data[columnName], false);
  }

  onNumberCellFocus(row: EditableRow, columnName: string, event: FocusEvent): void {
    this.onCellInputFocus(event);
    const key = this.getNumberCellKey(row, columnName);
    this.focusedNumberCellKey = key;
    this.numberCellEditDrafts.set(key, formatNumberCellDisplay(row.data[columnName], true));
  }

  onNumberCellBlur(row: EditableRow, columnName: string): void {
    const key = this.getNumberCellKey(row, columnName);
    this.numberCellEditDrafts.delete(key);
    this.focusedNumberCellKey = null;
    this.onCellBlur(row, columnName);
  }

  isStringCellOversized(value: unknown): boolean {
    if (value === null || value === undefined || value === '') {
      return false;
    }

    return !isStringCellWithinByteLimit(value);
  }

  /** Oversized placeholder only when not editing — keeps the input alive during large pastes. */
  shouldShowStringCellOversized(row: EditableRow, columnName: string): boolean {
    if (this.focusedStringCellKey === this.getCellEditKey(row, columnName)) {
      return false;
    }
    return this.isStringCellOversized(row.data[columnName]);
  }

  getStringCellDisplayValue(row: EditableRow, columnName: string): string {
    const key = this.getCellEditKey(row, columnName);
    if (this.stringCellEditDrafts.has(key)) {
      return this.stringCellEditDrafts.get(key) ?? '';
    }
    const value = row.data[columnName];
    return value === null || value === undefined ? '' : String(value);
  }

  onStringCellChange(row: EditableRow, columnName: string, value: string): void {
    this.stringCellEditDrafts.set(this.getCellEditKey(row, columnName), value);
  }

  clearStringCell(row: EditableRow, column: ColumnView, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();

    const tableId = this.selectedTable?._id;
    const schemaColumn = sortColumns(this.selectedTable?.schema).find((col) => col.name === column.name);
    if (!schemaColumn || schemaColumn.type !== 'string') {
      return;
    }

    row.data[column.name] = '';
    this.focusedStringCellKey = null;
    const editKey = this.getCellEditKey(row, column.name);
    this.stringCellEditDrafts.delete(editKey);
    this.cellEditSnapshots.set(editKey, '');
    this.commitCellValue(row, column.name, '');

    if (!tableId || !row._id) {
      this.cdr.detectChanges();
      return;
    }

    this.updateRowCell(tableId, row, schemaColumn);
    this.cdr.detectChanges();
  }

  onStringCellFocus(row: EditableRow, columnName: string, event: FocusEvent): void {
    if (this.isStringCellOversized(row.data[columnName])) {
      (event.target as HTMLInputElement | null)?.blur();
      return;
    }

    this.onCellInputFocus(event);
    const key = this.getCellEditKey(row, columnName);
    this.focusedStringCellKey = key;
    const column = sortColumns(this.selectedTable?.schema).find((col) => col.name === columnName);
    let current = row.data[columnName];
    if (column && isLikelyPersistedApiErrorText(current)) {
      current = this.defaultCellValue(column.type);
      row.data[columnName] = current;
    }
    const draft = current === null || current === undefined ? '' : String(current);
    this.stringCellEditDrafts.set(key, draft);
    this.cellEditSnapshots.set(key, draft);
  }

  onCellInputFocus(event: FocusEvent): void {
    const input = event.target as HTMLInputElement | null;
    if (!input) { return; }
    if (input.hasAttribute('readonly')) {
      input.removeAttribute('readonly');
    }
    input.setAttribute('autocomplete', 'one-time-code');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
  }

  onNumberCellChange(row: EditableRow, col: ColumnView, value: string): void {
    const key = this.getNumberCellKey(row, col.name);
    this.numberCellEditDrafts.set(key, value);
    const parsed = parseNumberCellValue(value);
    if (parsed === undefined) {
      return;
    }
    row.data[col.name] = parsed;
  }

  onCellInputEnterKeydown(event: KeyboardEvent): void {
    event.preventDefault();
  }

  onNumberCellKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const allowedKeys = [
      'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
    ];
    if (allowedKeys.includes(event.key)) {
      return;
    }
    if (/^\d$/.test(event.key)) {
      return;
    }
    const input = event.target as HTMLInputElement;
    const { value, selectionStart, selectionEnd } = input;
    const next =
      value.slice(0, selectionStart ?? value.length)
      + event.key
      + value.slice(selectionEnd ?? value.length);
    if (isValidNumberInputDraft(next)) {
      return;
    }
    event.preventDefault();
  }

  onNumberCellPaste(event: ClipboardEvent, row: EditableRow, col: ColumnView): void {
    event.preventDefault();
    const pasted = event.clipboardData?.getData('text') ?? '';
    const input = event.target as HTMLInputElement;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const next = input.value.slice(0, start) + pasted + input.value.slice(end);
    if (!isValidNumberInputDraft(next)) {
      return;
    }
    this.onNumberCellChange(row, col, next);
  }

  onDatetimeFocus(row: EditableRow, columnName: string, event: FocusEvent): void {
    this.onCellInputFocus(event);
    this.focusedDatetimeCellKey = this.getDatetimeCellKey(row, columnName);
    if (this.datetimeClosingPicker) {
      return;
    }
    const openedByPointer = this.datetimeOpenedByPointer;
    this.datetimeOpenedByPointer = false;
    if (!this.isAutoFocusingFirstCell && !openedByPointer && !this.datetimePickerOpen) {
      this.openDatetimePicker(event.target as HTMLInputElement);
    }
  }

  onDatetimeClick(event: MouseEvent): void {
    const input = event.target as HTMLInputElement;
    if (this.datetimePickerOpen) {
      this.closeDatetimePicker(input);
      return;
    }
    this.openDatetimePicker(input);
  }

  onDatetimePickerDismissed(): void {
    this.datetimePickerOpen = false;
  }

  private openDatetimePicker(input: HTMLInputElement | null): void {
    if (!input || typeof input.showPicker !== 'function') {
      return;
    }
    try {
      input.showPicker();
      this.datetimePickerOpen = true;
    } catch {
      // Some browsers reject showPicker outside a direct user gesture.
    }
  }

  private closeDatetimePicker(input: HTMLInputElement): void {
    this.datetimePickerOpen = false;
    this.datetimeClosingPicker = true;
    input.blur();
    requestAnimationFrame(() => {
      input.focus();
      setTimeout(() => {
        this.datetimeClosingPicker = false;
      }, 0);
    });
  }

  onDatetimeBlur(row: EditableRow, columnName: string): void {
    if (this.datetimeClosingPicker) {
      return;
    }
    this.datetimePickerOpen = false;
    this.focusedDatetimeCellKey = null;
    this.onCellBlur(row, columnName);
  }

  clearDatetimeCell(row: EditableRow, column: ColumnView, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    row.data[column.name] = '';
    this.onCellBlur(row, column.name);
  }

  onBooleanCellChange(row: EditableRow, column: ColumnView, checked: boolean): void {
    row.data[column.name] = checked;
    this.onCellBlur(row, column.name);
  }

  onStringCellBlur(row: EditableRow, columnName: string, event: FocusEvent): void {
    const key = this.getCellEditKey(row, columnName);
    const input = event.target as HTMLInputElement | null;
    const draft = this.stringCellEditDrafts.has(key)
      ? (this.stringCellEditDrafts.get(key) ?? '')
      : (input?.value ?? '');
    this.stringCellEditDrafts.delete(key);
    this.focusedStringCellKey = null;
    row.data[columnName] = draft;
    this.onCellBlur(row, columnName);
  }

  onCellBlur(row: EditableRow, columnName: string): void {
    const tableId = this.selectedTable?._id;
    const schema = sortColumns(this.selectedTable?.schema);
    if (!tableId || !schema.length) { return; }

    const column = schema.find((c) => c.name === columnName);
    if (!column) { return; }

    if (column.type === 'number') {
      row.data[columnName] = finalizeNumberCellValue(row.data[columnName]);
    }

    if (column.type === 'ttl') {
      const finalized = finalizeTtlCellValue(row.data[columnName]);
      if (row.data[columnName] !== '' && row.data[columnName] != null && finalized === null) {
        this.revertCellValue(row, columnName, column);
        this.showInvalidTtlError();
        this.cdr.detectChanges();
        return;
      }
      row.data[columnName] = finalized;
    }

    if (column.type === 'string' && !isStringCellWithinByteLimit(row.data[columnName])) {
      this.revertCellValue(row, columnName, column);
      this.showCellValueTooLargeError();
      this.cdr.detectChanges();
      return;
    }

    if (row._id) {
      if (!this.hasCellValueChanged(row, columnName, column)) {
        this.clearCellEditSnapshot(row, columnName);
        return;
      }
      this.updateRowCell(tableId, row, column);
      return;
    }

    if (!this.rowHasAnyValue(row)) { return; }

    if (row.isSaving) {
      row.pendingCellSave = true;
      return;
    }

    this.insertNewRow(tableId, row, schema);
  }

  private getCellEditKey(row: EditableRow, columnName: string): string {
    return `${row.localId}:${columnName}`;
  }

  private getCommittedCellKey(row: EditableRow, columnName: string): string {
    return `${row._id || row.localId}:${columnName}`;
  }

  private sanitizeStoredCellValue(value: unknown, column?: Column): unknown {
    if (column?.type === 'string' && isLikelyPersistedApiErrorText(value)) {
      return '';
    }
    return value;
  }

  private seedCommittedCellValues(row: EditableRow, schema: Column[]): void {
    schema.forEach((col) => {
      this.lastCommittedCellValues.set(
        this.getCommittedCellKey(row, col.name),
        this.sanitizeStoredCellValue(row.data[col.name], col),
      );
    });
  }

  private commitCellValue(row: EditableRow, columnName: string, value: unknown): void {
    this.lastCommittedCellValues.set(this.getCommittedCellKey(row, columnName), value);
  }

  private hasCellValueChanged(row: EditableRow, columnName: string, column: Column): boolean {
    const committedKey = this.getCommittedCellKey(row, columnName);
    const committedValue = this.lastCommittedCellValues.has(committedKey)
      ? this.lastCommittedCellValues.get(committedKey)
      : this.defaultCellValue(column.type);
    const currentSerialized = this.serializeCellValue(row.data[columnName], column.type);
    const committedSerialized = this.serializeCellValue(committedValue, column.type);
    return currentSerialized !== committedSerialized;
  }

  private didServerPersistCellValue(
    serverValue: unknown,
    intendedValue: unknown | undefined,
    type: ColumnType,
  ): boolean {
    if (!this.cellHasValue(intendedValue, type)) {
      return !this.cellHasValue(serverValue, type);
    }

    return this.serializeCellValue(serverValue, type)
      === this.serializeCellValue(intendedValue, type);
  }

  private getCellRevertValue(row: EditableRow, columnName: string, column?: Column): unknown {
    const editKey = this.getCellEditKey(row, columnName);
    if (this.cellEditSnapshots.has(editKey)) {
      return this.sanitizeStoredCellValue(this.cellEditSnapshots.get(editKey), column);
    }

    const committedKey = this.getCommittedCellKey(row, columnName);
    if (this.lastCommittedCellValues.has(committedKey)) {
      return this.sanitizeStoredCellValue(this.lastCommittedCellValues.get(committedKey), column);
    }

    return column ? this.defaultCellValue(column.type) : '';
  }

  private revertCellValue(row: EditableRow, columnName: string, column?: Column): void {
    row.data[columnName] = this.getCellRevertValue(row, columnName, column);
    this.cellEditSnapshots.delete(this.getCellEditKey(row, columnName));
  }

  private revertRowData(row: EditableRow, schema: Column[], snapshot: RowData): void {
    row.data = this.normalizeRowData(snapshot, schema);
    schema.forEach((col) => {
      this.cellEditSnapshots.delete(this.getCellEditKey(row, col.name));
    });
  }

  private showCellValueTooLargeError(): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant('DataTables.CellValueTooLarge'),
      4,
      'report_problem',
    );
  }

  private showCellSaveError(): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant('DataTables.CellSaveError'),
      4,
      'report_problem',
    );
  }

  private showTableSizeLimitExceededModal(): void {
    Swal.fire({
      title: this.translate.instant('DataTables.TableSizeLimitTitle'),
      text: this.translate.instant('DataTables.TableSizeLimitMessage'),
      icon: 'warning',
      confirmButtonText: this.translate.instant('Ok'),
    });
  }

  private showCellSaveFailureFeedback(err: unknown): void {
    if (isTableSizeLimitExceededError(err)) {
      this.showTableSizeLimitExceededModal();
      return;
    }
    if (isRequestEntityTooLargeError(err)) {
      this.showCellValueTooLargeError();
      return;
    }
    this.showCellSaveError();
  }

  private handleCellSaveHttpError(
    err: unknown,
    row: EditableRow,
    column: Column | undefined,
    columnName: string,
    rowSnapshot?: RowData,
    schema?: Column[],
  ): void {
    this.logger.error('[DATA-TABLES] cell save error', err);
    if (rowSnapshot && schema) {
      this.revertRowData(row, schema, rowSnapshot);
    } else if (columnName) {
      this.revertCellValue(row, columnName, column);
    }
    this.showCellSaveFailureFeedback(err);
    this.cdr.detectChanges();
  }

  private handleRowSaveSuccess(
    row: EditableRow,
    schema: Column[],
    saved?: RowDocument,
  ): void {
    if (isApiErrorPayload(saved)) {
      schema.forEach((col) => this.revertCellValue(row, col.name, col));
      this.showCellSaveFailureFeedback(saved);
      this.cdr.detectChanges();
      return;
    }

    if (saved?.data) {
      row.data = this.mergeRowDataFromServer(row.data, saved.data, schema);
    }
    schema.forEach((col) => {
      this.commitCellValue(row, col.name, row.data[col.name]);
      this.clearCellEditSnapshot(row, col.name);
    });
  }

  private handleCellSaveSuccess(
    row: EditableRow,
    column: Column,
    saved?: RowDocument,
    intendedValue?: unknown,
  ): void {
    if (isApiErrorPayload(saved)) {
      this.handleCellSaveHttpError(saved, row, column, column.name);
      return;
    }

    const resolvedValue = intendedValue ?? this.defaultCellValue(column.type);
    if (
      saved?.data
      && !this.didServerPersistCellValue(saved.data[column.name], intendedValue, column.type)
    ) {
      this.logger.warn(
        '[DATA-TABLES] server returned stale cell value after save',
        column.name,
        saved.data[column.name],
        intendedValue,
      );
    }

    row.data[column.name] = resolvedValue;
    this.commitCellValue(row, column.name, resolvedValue);
    this.clearCellEditSnapshot(row, column.name);
    this.refreshSelectedTableStats();
  }

  private clearCellEditSnapshot(row: EditableRow, columnName: string): void {
    this.cellEditSnapshots.delete(this.getCellEditKey(row, columnName));
  }

  private updateRowCell(tableId: string, row: EditableRow, column: Column): void {
    const intendedValue = row.data[column.name];
    this.dataTablesService.updateRow(tableId, {
      id_row: row._id!,
      data: { [column.name]: this.serializeCellValue(intendedValue, column.type) },
    }).subscribe({
      next: (saved) => {
        this.handleCellSaveSuccess(row, column, saved, intendedValue);
      },
      error: (err) => {
        this.handleCellSaveHttpError(err, row, column, column.name);
      },
    });
  }

  private persistNewRow(tableId: string, row: EditableRow, schema: Column[]): void {
    row.isSaving = true;
    const localSnapshot = { ...row.data };
    this.dataTablesService.insertRow(tableId, {
      data: this.serializeRowData(row.data, schema),
    }).subscribe({
      next: (saved: RowDocument) => {
        if (isApiErrorPayload(saved)) {
          row.isSaving = false;
          row.pendingCellSave = false;
          this.removeRowIfUnpersisted(row);
          this.handleCellSaveHttpError(saved, row, undefined, '', localSnapshot, schema);
          return;
        }

        row._id = saved._id;
        row.data = this.mergeRowDataFromServer(localSnapshot, saved.data, schema);
        row.isSaving = false;
        this.handleRowSaveSuccess(row, schema, saved);
        this.refreshSelectedTableStats();
        if (row.pendingCellSave) {
          row.pendingCellSave = false;
          this.syncFullRow(tableId, row, schema);
        }
      },
      error: (err) => {
        row.isSaving = false;
        row.pendingCellSave = false;
        this.removeRowIfUnpersisted(row);
        this.handleCellSaveHttpError(err, row, undefined, '', localSnapshot, schema);
      },
    });
  }

  private removeRowIfUnpersisted(row: EditableRow): void {
    if (row._id) {
      return;
    }

    this.rows = this.rows.filter((item) => item.localId !== row.localId);
    this.syncRowsPagination();
  }

  private insertNewRow(tableId: string, row: EditableRow, schema: Column[]): void {
    this.persistNewRow(tableId, row, schema);
  }

  private syncFullRow(tableId: string, row: EditableRow, schema: Column[]): void {
    if (!row._id) { return; }
    const localSnapshot = { ...row.data };
    this.dataTablesService.updateRow(tableId, {
      id_row: row._id,
      data: this.serializeRowData(row.data, schema),
    }).subscribe({
      next: (saved) => {
        if (isApiErrorPayload(saved)) {
          this.handleCellSaveHttpError(saved, row, undefined, '', localSnapshot, schema);
          return;
        }

        if (saved.data) {
          row.data = this.mergeRowDataFromServer(localSnapshot, saved.data, schema);
        }
        this.handleRowSaveSuccess(row, schema, saved);
        this.refreshSelectedTableStats();
      },
      error: (err) => {
        this.handleCellSaveHttpError(err, row, undefined, '', localSnapshot, schema);
      },
    });
  }

  toggleAddColumnPopover(): void {
    if (this.isAddColumnPopoverOpen) {
      this.closeAddColumnPopover();
    } else {
      this.resetAddColumnForm();
      this.isAddColumnPopoverOpen = true;
    }
  }

  closeAddColumnPopover(): void {
    this.isAddColumnPopoverOpen = false;
  }

  resetAddColumnForm(): void {
    this.newColumnName = '';
    this.newColumnType = 'string';
    this.isSavingColumn = false;
  }

  onNewColumnTypeChange(type: ColumnType): void {
    this.newColumnType = type;
  }

  private showInvalidTtlError(): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant('DataTables.InvalidTtl'),
      4,
      'report_problem',
    );
  }

  getTtlCellDisplayValue(row: EditableRow, columnName: string): string {
    return formatTtlCellDisplay(row.data[columnName]);
  }

  onTtlCellChange(row: EditableRow, col: ColumnView, value: string | number): void {
    if (value === '' || value === null || value === undefined) {
      row.data[col.name] = null;
      return;
    }
    const parsed = parseTtlCellValue(value);
    if (parsed === null) {
      return;
    }
    row.data[col.name] = parsed;
  }

  onTtlCellKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const allowedKeys = [
      'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End',
    ];
    if (allowedKeys.includes(event.key)) {
      return;
    }
    if (/^\d$/.test(event.key)) {
      return;
    }
    event.preventDefault();
  }

  onTtlCellPaste(event: ClipboardEvent, row: EditableRow, col: ColumnView): void {
    event.preventDefault();
    const pasted = (event.clipboardData?.getData('text') ?? '').trim();
    if (!isValidTtlSeconds(pasted)) {
      return;
    }
    this.onTtlCellChange(row, col, pasted);
  }

  private getAddColumnNameTrimmed(): string {
    return (this.newColumnName || '').trim();
  }

  showAddColumnNameRequiredError(): boolean {
    return this.isAddColumnPopoverOpen && !this.getAddColumnNameTrimmed();
  }

  showAddColumnInvalidNameError(): boolean {
    const name = this.getAddColumnNameTrimmed();
    return !!name && !isValidColumnName(name);
  }

  showAddColumnDuplicateNameError(): boolean {
    const name = this.getAddColumnNameTrimmed();
    if (!name || !isValidColumnName(name)) { return false; }
    return sortColumns(this.selectedTable?.schema).some(
      (c) => c.name.toLowerCase() === name.toLowerCase(),
    );
  }

  showAddColumnNameInputError(): boolean {
    return this.showAddColumnNameRequiredError()
      || this.showAddColumnInvalidNameError()
      || this.showAddColumnDuplicateNameError();
  }

  canSubmitAddColumn(): boolean {
    const name = this.getAddColumnNameTrimmed();
    return !!name
      && isValidColumnName(name)
      && !this.showAddColumnDuplicateNameError()
      && !this.isSavingColumn;
  }

  submitAddColumn(): void {
    const columnName = this.getAddColumnNameTrimmed();
    const table = this.selectedTable;
    if (!columnName || !table?._id) { return; }
    if (!isValidColumnName(columnName) || this.showAddColumnDuplicateNameError()) { return; }

    const body: ColumnInput = {
      name: columnName,
      type: this.newColumnType,
    };

    this.isSavingColumn = true;
    this.dataTablesService.addColumn(table._id, body).subscribe({
      next: (updated) => {
        this.isSavingColumn = false;
        const added = sortColumns(updated?.schema).find((c) => c.name === columnName);
        if (!added) {
          this.showCreateColumnError();
          return;
        }

        this.applyTableUpdate(table._id!, updated);
        this.rows = this.rows.map((row) => ({
          ...row,
          data: { ...row.data, [columnName]: this.defaultCellValue(added.type) },
        }));
        this.closeAddColumnPopover();
        this.logger.log('[DATA-TABLES] column added', columnName);
      },
      error: (err) => {
        this.isSavingColumn = false;
        this.logger.error('[DATA-TABLES] addColumn error', err);
        this.showCreateColumnError();
      },
    });
  }

  private showColumnNameValidationNotification(messageKey: string): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant(messageKey),
      4,
      'report_problem',
    );
  }

  private showCreateColumnError(): void {
    this.closeAddColumnPopover();
    this.showColumnNameValidationNotification('DataTables.CreateColumnError');
  }

  isRenamingColumn(col: ColumnView): boolean {
    return this.renamingColumnId === col.id;
  }

  onRenameColumn(col: ColumnView | null): void {
    if (!col) { return; }
    this.renamingColumnId = col.id;
    this.renameColumnDraft = col.name;
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.dt-col-name-input');
      input?.focus();
      input?.select();
    });
  }

  onRenameColumnBlur(): void {
    if (!this.renamingColumnId || this.isRenamingColumnSaving) { return; }
    this.commitRenameColumn();
  }

  onRenameColumnKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitRenameColumn();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelRenameColumn();
    }
  }

  cancelRenameColumn(): void {
    this.renamingColumnId = null;
    this.renameColumnDraft = '';
  }

  private refocusRenameColumnInput(): void {
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.dt-col-name-input');
      input?.focus();
      input?.select();
    });
  }

  commitRenameColumn(): void {
    const columnId = this.renamingColumnId;
    const table = this.selectedTable;
    const schema = sortColumns(table?.schema);
    const currentColumn = schema.find((c) => c.id === columnId);
    if (!columnId || !table?._id || !currentColumn || this.isRenamingColumnSaving) { return; }

    const newName = (this.renameColumnDraft || '').trim();
    if (!newName || newName === currentColumn.name) {
      this.cancelRenameColumn();
      return;
    }

    if (!isValidColumnName(newName)) {
      this.showColumnNameValidationNotification('DataTables.InvalidColumnName');
      this.refocusRenameColumnInput();
      return;
    }

    const duplicate = schema.some(
      (c) => c.id !== columnId && c.name.toLowerCase() === newName.toLowerCase(),
    );
    if (duplicate) {
      this.showColumnNameValidationNotification('DataTables.DuplicateColumnName');
      this.refocusRenameColumnInput();
      return;
    }

    const oldName = currentColumn.name;
    this.isRenamingColumnSaving = true;
    this.dataTablesService.renameColumn(table._id, columnId, { name: newName }).subscribe({
      next: (updated) => {
        this.isRenamingColumnSaving = false;
        const renamed = sortColumns(updated?.schema).find((c) => c.id === columnId);
        if (!renamed) {
          this.showRenameColumnError();
          return;
        }

        this.applyTableUpdate(table._id!, updated);
        this.rows = this.rows.map((row) => {
          const migrated = { ...row.data };
          if (Object.prototype.hasOwnProperty.call(migrated, oldName)) {
            migrated[newName] = migrated[oldName];
            delete migrated[oldName];
          }
          return {
            ...row,
            data: this.normalizeRowData(migrated, sortColumns(updated.schema)),
          };
        });
        this.cancelRenameColumn();
        this.logger.log('[DATA-TABLES] column renamed', oldName, '→', newName);
      },
      error: (err) => {
        this.isRenamingColumnSaving = false;
        this.logger.error('[DATA-TABLES] renameColumn error', err);
        this.showRenameColumnError();
      },
    });
  }

  private showRenameColumnError(): void {
    this.cancelRenameColumn();
    this.showColumnNameValidationNotification('DataTables.RenameColumnError');
  }

  onDeleteColumn(col: ColumnView | null): void {
    if (!col || this.isDeletingColumn || !this.canDeleteColumn()) { return; }

    Swal.fire({
      title: this.translate.instant('DataTables.DeleteColumn'),
      text: this.translate.instant('DataTables.DeleteColumnConfirmMessage', { column_name: col.name }),
      icon: 'warning',
      showCloseButton: false,
      showCancelButton: true,
      showConfirmButton: true,
      confirmButtonText: this.translate.instant('Delete'),
      cancelButtonText: this.translate.instant('Cancel'),
      reverseButtons: true,
      focusCancel: true,
    }).then((result) => {
      if (result.isConfirmed) {
        this.deleteColumn(col);
      }
    });
  }

  private deleteColumn(col: ColumnView): void {
    const table = this.selectedTable;
    if (!table?._id || !col.id || this.isDeletingColumn) {
      return;
    }

    if (this.renamingColumnId === col.id) {
      this.cancelRenameColumn();
    }

    this.isDeletingColumn = true;
    this.dataTablesService.deleteColumn(table._id, col.id).subscribe({
      next: (updated) => {
        this.isDeletingColumn = false;
        const stillExists = sortColumns(updated?.schema).some((c) => c.id === col.id);
        if (stillExists) {
          this.showDeleteColumnError();
          return;
        }

        this.applyTableUpdate(table._id!, updated);
        const schema = sortColumns(updated.schema);
        if (!schema.length) {
          this.rows = [];
        } else {
          this.rows = this.rows.map((row) => {
            const migrated = { ...row.data };
            delete migrated[col.name];
            return { ...row, data: this.normalizeRowData(migrated, schema) };
          });
        }
        this.refreshSelectedTableStats();
        this.logger.log('[DATA-TABLES] column deleted', col.name);
      },
      error: (err) => {
        this.isDeletingColumn = false;
        this.logger.error('[DATA-TABLES] deleteColumn error', err);
        this.showDeleteColumnError();
      },
    });
  }

  private showDeleteColumnError(): void {
    this.notify.showWidgetStyleUpdateNotification(
      this.translate.instant('DataTables.DeleteColumnError'),
      4,
      'report_problem',
    );
  }
}

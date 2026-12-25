import { OfflineBanner } from '@/components/app/OfflineBanner'
import type { AppShellProps } from '@/components/app-shell-props'
import { AppDialogs } from '@/components/AppDialogs'
import { AppShellMain } from '@/components/AppShellMain'
import { AppShellSidebar } from '@/components/AppShellSidebar'
import {
  ResizableHandle,
  ResizablePanelGroup
} from '@/components/ui/resizable'
import { WindowsCaptionButtons } from '@/components/WindowsCaptionButtons'
import { SHELL_PANEL_GROUP_ID } from '@/hooks/useSidebarPixelWidth'
import { SHELL_PANELS_AUTO_SAVE_ID } from '@/lib/app-storage'
import { cn } from '@/lib/utils'

export type { AppShellProps } from '@/components/app-shell-props'

export function AppShell(props: AppShellProps) {
  return (
    <>
      {/*
        No full-width title bar above the split — the sidebar|main vertical
        divider must run edge-to-edge. Traffic-light clearance
        lives in .sandwalk-sidebar-chrome under mac overlay.
      */}
      <div className="sandwalk-shell bg-background relative flex h-full w-full flex-col overflow-hidden">
        <WindowsCaptionButtons />
        <ResizablePanelGroup
          id={SHELL_PANEL_GROUP_ID}
          direction="horizontal"
          autoSaveId={SHELL_PANELS_AUTO_SAVE_ID}
          className="sandwalk-shell-panels min-h-0 w-full flex-1 overflow-hidden"
        >
        <AppShellSidebar
          client={props.client}
          sidebarPanelRef={props.sidebarPanelRef}
          isDashboard={props.isDashboard}
          dashboardSection={props.dashboardSection}
          sidebarUserName={props.sidebarUserName}
          sidebarCollapsed={props.sidebarCollapsed}
          setSidebarCollapsed={props.setSidebarCollapsed}
          logoutSession={props.logoutSession}
          refreshCloudUserName={props.refreshCloudUserName}
          health={props.health}
          backendUrl={props.backendUrl}
          projects={props.projects}
          activeProjectId={props.activeProjectId}
          sections={props.sections}
          collapsedSidebarSections={props.collapsedSidebarSections}
          sessionId={props.sessionId}
          activityBySessionId={props.activityBySessionId}
          orderedVisibleSessionIds={props.orderedVisibleSessionIds}
          selectedSessionIds={props.selectedSessionIds}
          threadMenuOpenId={props.threadMenuOpenId}
          batchBusy={props.batchBusy}
          navigate={props.navigate}
          setProjectScopeId={props.setProjectScopeId}
          selectAllProjects={props.selectAllProjects}
          selectProjectScope={props.selectProjectScope}
          setNewProjectOpen={props.setNewProjectOpen}
          setGlobalSearchOpen={props.setGlobalSearchOpen}
          loadProjects={props.loadProjects}
          createSession={props.createSession}
          clearSessionSelection={props.clearSessionSelection}
          batchMarkReadSelected={props.batchMarkReadSelected}
          batchArchiveSelected={props.batchArchiveSelected}
          batchMoveSelected={props.batchMoveSelected}
          batchExportSelected={props.batchExportSelected}
          setBatchDeletePending={props.setBatchDeletePending}
          onBatchSplitView={props.createSplitFromSidebar}
          canBatchSplitView={props.canSplitFromSidebar}
          onSelectTabGroup={props.onSelectTabGroup}
          onRenameTabGroup={props.onRenameTabGroup}
          onGoToChatProject={props.onGoToChatProject}
          onDissolveTabGroup={props.dissolveTabGroup}
          onCloseTabGroup={props.closeTabGroup}
          onSetTabGroupColor={props.setTabGroupColor}
          onSetTabGroupPinned={props.setTabGroupPinned}
          activeGroupChildId={props.activeGroup?.activeChatId ?? null}
          openGroupId={props.activeGroup?.id ?? null}
          setTabGroupActiveChat={props.setTabGroupActiveChat}
          setCollapsedSidebarSections={props.setCollapsedSidebarSections}
          selectSessionRange={props.selectSessionRange}
          toggleSessionSelected={props.toggleSessionSelected}
          setSelectionAnchorId={props.setSelectionAnchorId}
          openSessionTab={props.openSessionTab}
          prefetchSessionMessages={props.prefetchSessionMessages}
          setThreadMenuOpenId={props.setThreadMenuOpenId}
          openRenameDialog={props.openRenameDialog}
          updateSession={props.updateSession}
          exportTranscript={props.exportTranscript}
          setDeleteTarget={props.setDeleteTarget}
          terminals={props.terminals}
          onCloseTerminal={props.onCloseTerminal}
          onRemoveTerminalFromSplit={props.onRemoveTerminalFromSplit}
          activeTerminalId={props.activeTerminalId}
          onMoveTerminalToProject={props.onMoveTerminalToProject}
          onRenameTerminal={props.onRenameTerminal}
          onToggleTerminalOrganizeLabel={props.onToggleTerminalOrganizeLabel}
        />

        <ResizableHandle
          withHandle={false}
          className={cn(
            'sandwalk-shell-resize-handle w-px !bg-transparent',
            props.sidebarCollapsed && 'pointer-events-none opacity-0'
          )}
        />

        <AppShellMain
          sidebarCollapsed={props.sidebarCollapsed}
          setSidebarCollapsed={props.setSidebarCollapsed}
          showSessionTabs={props.showSessionTabs}
          terminals={props.terminals ?? []}
          promptRenameTerminal={props.onRenameTerminal ?? (() => {})}
          deleteTerminalPermanently={async terminalId => {
            await props.onCloseTerminal?.(terminalId)
          }}
          toggleTerminalOrganizeLabel={async (terminalId, label) => {
            await props.onToggleTerminalOrganizeLabel?.(terminalId, label)
          }}
          moveTerminalToProject={async (terminalId, projectId) => {
            await props.onMoveTerminalToProject?.(terminalId, projectId)
          }}
          isHome={props.isHome}
          isLibrary={props.isLibrary}
          isSites={props.isSites}
          siteId={props.siteId}
          isProjectHome={props.isProjectHome}
          isDashboard={props.isDashboard}
          activeTitle={props.activeTitle}
          isDashboardOverview={props.isDashboardOverview}
          isDashboardStatus={props.isDashboardStatus}
          isDashboardGeneral={props.isDashboardGeneral}
          isDashboardAppearance={props.isDashboardAppearance}
          isDashboardAgentRuntime={props.isDashboardAgentRuntime}
          isDashboardAgentSandbox={props.isDashboardAgentSandbox}
          isDashboardAgentSecurity={props.isDashboardAgentSecurity}
          isDashboardAgentPrompts={props.isDashboardAgentPrompts}
          isDashboardVoice={props.isDashboardVoice}
          isDashboardModels={props.isDashboardModels}
          isDashboardData={props.isDashboardData}
          isDashboardTools={props.isDashboardTools}
          isDashboardDoctor={props.isDashboardDoctor}
          isDashboardLogs={props.isDashboardLogs}
          isDashboardBench={props.isDashboardBench}
          isDashboardStorage={props.isDashboardStorage}
          isDashboardEnvironment={props.isDashboardEnvironment}
          isSkills={props.isSkills}
          isIntegrations={props.isIntegrations}
          isDashboardMcp={props.isDashboardMcp}
          isDashboardSpecialists={props.isDashboardSpecialists}
          client={props.client}
          navigate={props.navigate}
          location={props.location}
          dashboardSection={props.dashboardSection}
          dashboardSkeletonKind={props.dashboardSkeletonKind}
          backendUrl={props.backendUrl}
          health={props.health}
          connecting={props.connecting}
          sessions={props.sessions}
          projects={props.projects}
          sessionPreviews={props.sessionPreviews}
          activeProjectId={props.activeProjectId}
          skills={props.skills}
          skillDetail={props.skillDetail}
          catalogSkillRoute={props.catalogSkillRoute}
          catalogSearchEnabled={props.catalogSearchEnabled}
          isCatalogSearchPath={props.isCatalogSearchPath}
          skillsViewMode={props.skillsViewMode}
          integrations={props.integrations}
          integrationValues={props.integrationValues}
          selectedIntegrationKey={props.selectedIntegrationKey}
          mcpServers={props.mcpServers}
          mcpCatalog={props.mcpCatalog}
          mcpCatalogLoading={props.mcpCatalogLoading}
          mcpCatalogDetailId={props.mcpCatalogDetailId}
          mcpServerDetailId={props.mcpServerDetailId}
          mcpDetailCatalogEntry={props.mcpDetailCatalogEntry}
          mcpDetailServer={props.mcpDetailServer}
          isMcpDetail={props.isMcpDetail}
          specialists={props.specialists}
          specialistsLoading={props.specialistsLoading}
          specialistsViewMode={props.specialistsViewMode}
          specialistsEditId={props.specialistsEditId}
          runtimeSettings={props.runtimeSettings}
          sandboxSettings={props.sandboxSettings}
          isSandboxLocalDetail={props.isSandboxLocalDetail}
          isSandboxModalDetail={props.isSandboxModalDetail}
          setSkillDetail={props.setSkillDetail}
          setIntegrationValues={props.setIntegrationValues}
          setRuntimeSettings={props.setRuntimeSettings}
          setSandboxSettings={props.setSandboxSettings}
          loadSkills={props.loadSkills}
          loadIntegrations={props.loadIntegrations}
          loadMcpServers={props.loadMcpServers}
          refreshMcp={props.refreshMcp}
          loadSpecialists={props.loadSpecialists}
          loadModelOptions={props.loadModelOptions}
          loadSessions={props.loadSessions}
          loadSessionPreviews={props.loadSessionPreviews}
          loadServerStatus={props.loadServerStatus}
          loadAccountForUi={props.loadAccountForUi}
          logoutAccount={props.logoutAccount}
          changeBackend={props.changeBackend}
          disconnectBackend={props.disconnectBackend}
          loadStorage={props.loadStorage}
          loadEnvironment={props.loadEnvironment}
          refreshSessionSandbox={props.refreshSessionSandbox}
          togglePinProject={props.togglePinProject}
          deleteProject={props.deleteProject}
          setNewProjectOpen={props.setNewProjectOpen}
          setProjectSettingsOpen={props.setProjectSettingsOpen}
          setProjectScopeId={props.setProjectScopeId}
          createSession={props.createSession}
          openTabs={props.openTabs}
          openTabIds={props.openTabIds}
          sessionId={props.sessionId}
          session={props.session}
          openSessionTab={props.openSessionTab}
          pendingMentionRef={props.pendingMentionRef}
          pendingAttachmentsRef={props.pendingAttachmentsRef}
          prefetchSessionMessages={props.prefetchSessionMessages}
          closeSessionTab={props.closeSessionTab}
          closeOtherSessionTabs={props.closeOtherSessionTabs}
          reorderSessionTabs={props.reorderSessionTabs}
          openRenameDialog={props.openRenameDialog}
          updateSession={props.updateSession}
          exportTranscript={props.exportTranscript}
          setDeleteTarget={props.setDeleteTarget}
          selectProjectScope={props.selectProjectScope}
          cliMenuOpen={props.cliMenuOpen}
          setCliMenuOpen={props.setCliMenuOpen}
          copiedResumeCommand={props.copiedResumeCommand}
          setCopiedResumeCommand={props.setCopiedResumeCommand}
          terminalOpen={props.terminalOpen}
          setTerminalOpen={props.setTerminalOpen}
          filesPanelCollapsed={props.filesPanelCollapsed}
          setFilesPanelCollapsed={props.setFilesPanelCollapsed}
          isInspect={props.isInspect}
          messages={props.messages}
          tools={props.tools}
          messagesLoaded={props.messagesLoaded}
          runActive={props.runActive}
          showChatSkeleton={props.showChatSkeleton}
          agentComposerSlotProps={props.agentComposerSlotProps}
          recentProjectIds={props.recentProjectIds}
          selectAllProjects={props.selectAllProjects}
          chatScrollRef={props.chatScrollRef}
          chatEndRef={props.chatEndRef}
          conversationTimeline={props.conversationTimeline}
          expandedToolRunKeys={props.expandedToolRunKeys}
          patchChat={props.patchChat}
          runIdByMessageId={props.runIdByMessageId}
          usageByRunId={props.usageByRunId}
          copiedMessageId={props.copiedMessageId}
          setCopiedMessageId={props.setCopiedMessageId}
          activeRunTools={props.activeRunTools}
          activeRunTodos={props.activeRunTodos}
          activeBuildPlan={props.activeBuildPlan}
          builtPlanPaths={props.builtPlanPaths}
          liveDelta={props.liveDelta}
          pendingApproval={props.pendingApproval}
          approvalSubmitting={props.approvalSubmitting}
          onSubmitApprovals={props.onSubmitApprovals}
          showScrollToBottom={props.showScrollToBottom}
          scrollChatToBottom={props.scrollChatToBottom}
          error={props.error}
          canShowFilesPanel={props.canShowFilesPanel}
          filesPanelRef={props.filesPanelRef}
          workspaceVersion={props.workspaceVersion}
          draftWorkspaceSessionId={props.draftWorkspaceSessionId}
          setDraftWorkspaceSessionId={props.setDraftWorkspaceSessionId}
          pendingOpenPath={props.pendingOpenPath}
          setPendingOpenPath={props.setPendingOpenPath}
          setComposer={props.setComposer}
          setComposerFiles={props.setComposerFiles}
          activeGroup={props.activeGroup}
          perSessionBaseArgs={props.perSessionBaseArgs}
          allSessions={props.allSessions}
          setTabGroupActiveChat={props.setTabGroupActiveChat}
          setTabGroupLayoutForMonitor={props.setTabGroupLayoutForMonitor}
          tabGroups={props.tabGroups}
          onSplitWithNextTab={props.onSplitWithNextTab}
          onSplitPane={props.onSplitPane}
          onPickSplitPartner={props.onPickSplitPartner}
          onCancelPendingSplit={props.onCancelPendingSplit}
          onAddChatToSplit={props.onAddChatToSplit}
          onRemoveChatFromSplit={props.onRemoveChatFromSplit}
          dissolveTabGroup={props.dissolveTabGroup}
          renameTabGroup={props.onRenameTabGroup}
          setTabGroupColor={props.setTabGroupColor}
          setTabGroupPinned={props.setTabGroupPinned}
          closeTabGroup={props.closeTabGroup}
          selectedChatIds={props.selectedChatIds}
          toggleSelectChat={props.toggleSelectChat}
          clearSelectChats={props.clearSelectChats}
          createSplitFromSelection={props.createSplitFromSelection}
        />
        </ResizablePanelGroup>
        {props.offlineStatus && (
          <OfflineBanner
            isOffline={props.offlineStatus.isOffline}
            justOnline={props.offlineStatus.justOnline}
            message={props.offlineStatus.message}
            featuresAffected={props.offlineStatus.featuresAffected}
          />
        )}
      </div>

      <AppDialogs
        client={props.client}
        navigate={props.navigate}
        globalSearchOpen={props.globalSearchOpen}
        setGlobalSearchOpen={props.setGlobalSearchOpen}
        sessions={props.sessions}
        sessionId={props.sessionId}
        sessionTitle={props.session?.title}
        activeProject={props.activeProject}
        activeProjectId={props.activeProjectId}
        workspaceFiles={props.workspaceFiles}
        openSessionTab={props.openSessionTab}
        setFilesPanelCollapsed={props.setFilesPanelCollapsed}
        setPendingOpenPath={props.setPendingOpenPath}
        pendingMentionRef={props.pendingMentionRef}
        setComposer={props.setComposer}
        setComposerFiles={props.setComposerFiles}
        createSession={props.createSession}
        newProjectOpen={props.newProjectOpen}
        setNewProjectOpen={props.setNewProjectOpen}
        createProject={props.createProject}
        projectSettingsOpen={props.projectSettingsOpen}
        setProjectSettingsOpen={props.setProjectSettingsOpen}
        saveProjectSettings={props.saveProjectSettings}
        renameTarget={props.renameTarget}
        renameValue={props.renameValue}
        setRenameTarget={props.setRenameTarget}
        setRenameValue={props.setRenameValue}
        submitRename={props.submitRename}
        renameGroupTarget={props.renameGroupTarget}
        renameGroupValue={props.renameGroupValue}
        setRenameGroupTarget={props.setRenameGroupTarget}
        setRenameGroupValue={props.setRenameGroupValue}
        submitRenameGroup={props.submitRenameGroup}
        renameTerminalTarget={props.renameTerminalTarget}
        renameTerminalValue={props.renameTerminalValue}
        setRenameTerminalTarget={props.setRenameTerminalTarget}
        setRenameTerminalValue={props.setRenameTerminalValue}
        submitRenameTerminal={props.submitRenameTerminal}
        deleteTarget={props.deleteTarget}
        setDeleteTarget={props.setDeleteTarget}
        confirmDelete={props.confirmDelete}
        batchDeletePending={props.batchDeletePending}
        setBatchDeletePending={props.setBatchDeletePending}
        batchBusy={props.batchBusy}
        selectedSessionIds={props.selectedSessionIds}
        confirmBatchDelete={props.confirmBatchDelete}
      />
    </>
  )
}

import * as React from "react";

/** Props of {@link WorkspaceSwitchSentinel}. */
export interface WorkspaceSwitchSentinelProps {
  readonly activeId: string;
  readonly onBeforeSwitch: (from: string, to: string) => void;
  readonly onAfterSwitch: (from: string, to: string) => void;
}

/**
 * The one React hook that runs after render but before the DOM changes: `getSnapshotBeforeUpdate`. When `activeId`
 * changes for any reason the caller did not route itself (a host that sets the active workspace directly, from a tab),
 * this is the last moment the outgoing view is still in the DOM and can be captured for the transition;
 * `componentDidUpdate` then settles the stage over the incoming view. Renders nothing.
 */
export class WorkspaceSwitchSentinel extends React.Component<WorkspaceSwitchSentinelProps> {
  getSnapshotBeforeUpdate(prev: WorkspaceSwitchSentinelProps): null {
    if (prev.activeId !== this.props.activeId) {
      this.props.onBeforeSwitch(prev.activeId, this.props.activeId);
    }
    return null;
  }

  componentDidUpdate(prev: WorkspaceSwitchSentinelProps): void {
    if (prev.activeId !== this.props.activeId) {
      this.props.onAfterSwitch(prev.activeId, this.props.activeId);
    }
  }

  render(): null {
    return null;
  }
}

<?php
/**
 * Removes the plugin's single option when the plugin is deleted, on every site of a network.
 *
 * @package WebMCPKit
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

if ( function_exists( 'is_multisite' ) && is_multisite() ) {
	foreach ( get_sites( array( 'fields' => 'ids', 'number' => 0 ) ) as $webmcp_kit_site_id ) {
		switch_to_blog( (int) $webmcp_kit_site_id );
		delete_option( 'webmcp_kit_settings' );
		restore_current_blog();
	}
} else {
	delete_option( 'webmcp_kit_settings' );
}

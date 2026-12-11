<?php
/**
 * Plugin Name:       WebMCP Kit
 * Plugin URI:        https://github.com/malik7mb7/webmcp-kit
 * Description:       Marks your site search and chosen forms as WebMCP tools that browser AI agents can fill in. Forms that send data always wait for the visitor to press the button.
 * Version:           0.1.0
 * Requires at least: 6.5
 * Requires PHP:      8.1
 * Author:            malik7mb7
 * Author URI:        https://malik7mb7.com/en/
 * License:           MIT
 * License URI:       https://opensource.org/licenses/MIT
 * Text Domain:       webmcp-kit
 *
 * @package WebMCPKit
 */

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/includes/class-webmcp-kit.php';

WebMCP_Kit::init( __FILE__ );
